import {
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "./client.js";
import { bracketPK, inviteSK, inviteGSI1PK, inviteGSI1SK } from "./keys.js";
import type { Invite } from "@worldcup/shared";

/**
 * Create a new invite. Uses a condition expression to reject duplicate
 * email + bracket combinations (same PK/SK pair).
 * Throws ConditionalCheckFailedException if the invite already exists.
 */
export async function createInvite(invite: Invite): Promise<void> {
  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        PK: bracketPK(invite.bracketId),
        SK: inviteSK(invite.email),
        GSI1PK: inviteGSI1PK(invite.token),
        GSI1SK: inviteGSI1SK(invite.bracketId),
        email: invite.email,
        token: invite.token,
        status: invite.status,
        bracketId: invite.bracketId,
        bracketName: invite.bracketName,
        createdAt: invite.createdAt,
      },
      ConditionExpression:
        "attribute_not_exists(PK) AND attribute_not_exists(SK)",
    })
  );
}

/**
 * Look up an invite by its unique token using GSI1.
 * Returns null if no invite matches the token.
 */
export async function getInviteByToken(token: string): Promise<Invite | null> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: "GSI1",
      KeyConditionExpression: "GSI1PK = :pk",
      ExpressionAttributeValues: {
        ":pk": inviteGSI1PK(token),
      },
    })
  );

  const item = result.Items?.[0];
  if (!item) return null;

  return {
    email: item.email,
    token: item.token,
    status: item.status,
    bracketId: item.bracketId,
    bracketName: item.bracketName,
    createdAt: item.createdAt,
  } as Invite;
}

/**
 * Get an invite by bracket ID and email (direct key lookup).
 * Returns null if not found.
 */
export async function getInviteByEmail(
  bracketId: string,
  email: string
): Promise<Invite | null> {
  const result = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: bracketPK(bracketId),
        SK: inviteSK(email),
      },
    })
  );

  if (!result.Item) return null;

  return {
    email: result.Item.email,
    token: result.Item.token,
    status: result.Item.status,
    bracketId: result.Item.bracketId,
    bracketName: result.Item.bracketName,
    createdAt: result.Item.createdAt,
  } as Invite;
}

/**
 * Find all pending invites for a given email address across all brackets.
 * Uses a Scan with filter — acceptable for low-traffic workloads.
 */
export async function getPendingInvitesByEmail(
  email: string
): Promise<Invite[]> {
  const result = await docClient.send(
    new ScanCommand({
      TableName: TABLE_NAME,
      FilterExpression:
        "begins_with(SK, :skPrefix) AND email = :email AND #status = :status",
      ExpressionAttributeNames: {
        "#status": "status",
      },
      ExpressionAttributeValues: {
        ":skPrefix": "INVITE#",
        ":email": email,
        ":status": "pending",
      },
    })
  );

  return (result.Items ?? []).map((item) => ({
    email: item.email,
    token: item.token,
    status: item.status,
    bracketId: item.bracketId,
    bracketName: item.bracketName,
    createdAt: item.createdAt,
  })) as Invite[];
}

/**
 * Accept an invite by token. Looks up the invite via GSI1, then updates
 * the status to "accepted" on the base table item.
 * Returns the accepted invite, or null if the token is not found.
 */
export async function acceptInvite(token: string): Promise<Invite | null> {
  const invite = await getInviteByToken(token);
  if (!invite) return null;

  await docClient.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: bracketPK(invite.bracketId),
        SK: inviteSK(invite.email),
      },
      UpdateExpression: "SET #status = :status",
      ExpressionAttributeNames: {
        "#status": "status",
      },
      ExpressionAttributeValues: {
        ":status": "accepted",
      },
    })
  );

  return { ...invite, status: "accepted" };
}
