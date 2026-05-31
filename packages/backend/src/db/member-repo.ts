import {
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "./client.js";
import { bracketPK, memberSK, memberGSI1PK, memberGSI1SK } from "./keys.js";
import type { BracketMember, MemberStatus } from "../../../shared/src/types.js";

/**
 * Returns true if the email belongs to at least one bracket as a member.
 * Used by auth to gate first-time user registration.
 */
export async function hasBracketMembership(email: string): Promise<boolean> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: "GSI1",
      KeyConditionExpression: "GSI1PK = :pk AND begins_with(GSI1SK, :skPrefix)",
      ExpressionAttributeValues: {
        ":pk": memberGSI1PK(email),
        ":skPrefix": "BRACKET#",
      },
      Limit: 1,
    })
  );
  return (result.Items?.length ?? 0) > 0;
}

/**
 * Add a member to a bracket.
 */
export async function addMember(
  bracketId: string,
  member: Omit<BracketMember, "bracketId">
): Promise<void> {
  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        PK: bracketPK(bracketId),
        SK: memberSK(member.email),
        GSI1PK: memberGSI1PK(member.email),
        GSI1SK: memberGSI1SK(bracketId),
        email: member.email,
        name: member.name,
        role: member.role,
        status: member.status,
        joinedAt: member.joinedAt,
      },
    })
  );
}

/**
 * Get a single member from a bracket by email. Returns null if not found.
 */
export async function getMember(
  bracketId: string,
  email: string
): Promise<BracketMember | null> {
  const result = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: bracketPK(bracketId),
        SK: memberSK(email),
      },
    })
  );

  if (!result.Item) return null;

  return {
    email: result.Item.email,
    name: result.Item.name,
    role: result.Item.role,
    status: result.Item.status,
    joinedAt: result.Item.joinedAt,
    bracketId,
  } as BracketMember;
}

/**
 * List all members of a bracket.
 */
export async function listMembers(
  bracketId: string
): Promise<BracketMember[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
      ExpressionAttributeValues: {
        ":pk": bracketPK(bracketId),
        ":skPrefix": "MEMBER#",
      },
    })
  );

  return (result.Items ?? []).map((item) => ({
    email: item.email,
    name: item.name,
    role: item.role,
    status: item.status,
    joinedAt: item.joinedAt,
    bracketId,
  })) as BracketMember[];
}

/**
 * Update the status of a member in a bracket.
 */
export async function updateMemberStatus(
  bracketId: string,
  email: string,
  status: MemberStatus
): Promise<void> {
  await docClient.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: bracketPK(bracketId),
        SK: memberSK(email),
      },
      UpdateExpression: "SET #status = :status",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: { ":status": status },
    })
  );
}
