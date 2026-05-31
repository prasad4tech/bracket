import {
  PutCommand,
  GetCommand,
  QueryCommand,
  UpdateCommand,
  BatchGetCommand,
  BatchWriteCommand,
  ScanCommand,
  DeleteCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "./client.js";
import {
  bracketPK,
  bracketSK,
  memberGSI1PK,
  memberGSI1SK,
} from "./keys.js";
import { normalizePointsConfig, type Bracket, type PointsConfig } from "@worldcup/shared";

/**
 * Create a new bracket. Uses a condition expression to prevent duplicate bracketIds.
 * Throws a ConditionalCheckFailedException if the bracketId already exists.
 */
export async function createBracket(bracket: Bracket): Promise<void> {
  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        PK: bracketPK(bracket.bracketId),
        SK: bracketSK(),
        bracketId: bracket.bracketId,
        name: bracket.name,
        adminEmail: bracket.adminEmail,
        locked: bracket.locked,
        lockedAt: bracket.lockedAt,
        groupStageLocked: bracket.groupStageLocked,
        groupStageLockedAt: bracket.groupStageLockedAt,
        pointsConfig: bracket.pointsConfig,
        createdAt: bracket.createdAt,
      },
      ConditionExpression: "attribute_not_exists(PK)",
    })
  );
}

/**
 * Get a bracket by its ID. Returns null if not found.
 */
export async function getBracket(bracketId: string): Promise<Bracket | null> {
  const result = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: bracketPK(bracketId),
        SK: bracketSK(),
      },
    })
  );

  if (!result.Item) return null;

  return {
    bracketId: result.Item.bracketId,
    name: result.Item.name,
    adminEmail: result.Item.adminEmail,
    locked: result.Item.locked,
    lockedAt: result.Item.lockedAt,
    groupStageLocked: result.Item.groupStageLocked ?? false,
    groupStageLockedAt: result.Item.groupStageLockedAt ?? null,
    pointsConfig: normalizePointsConfig(result.Item.pointsConfig),
    createdAt: result.Item.createdAt,
  } as Bracket;
}

/**
 * Update the lock state of a bracket.
 * Sets `locked` and `lockedAt` (ISO timestamp when locking, null when unlocking).
 */
export async function updateLockState(
  bracketId: string,
  locked: boolean
): Promise<void> {
  await docClient.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: bracketPK(bracketId),
        SK: bracketSK(),
      },
      UpdateExpression: "SET locked = :locked, lockedAt = :lockedAt",
      ExpressionAttributeValues: {
        ":locked": locked,
        ":lockedAt": locked ? new Date().toISOString() : null,
      },
    })
  );
}

/**
 * Update the group stage lock state of a bracket.
 * Sets `groupStageLocked` and `groupStageLockedAt`.
 */
export async function updateGroupStageLockState(
  bracketId: string,
  groupStageLocked: boolean
): Promise<void> {
  await docClient.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: bracketPK(bracketId),
        SK: bracketSK(),
      },
      UpdateExpression: "SET groupStageLocked = :gsl, groupStageLockedAt = :gsla",
      ExpressionAttributeValues: {
        ":gsl": groupStageLocked,
        ":gsla": groupStageLocked ? new Date().toISOString() : null,
      },
    })
  );
}

/**
 * Update the points configuration for a bracket.
 */
export async function updatePointsConfig(
  bracketId: string,
  config: PointsConfig
): Promise<void> {
  await docClient.send(
    new UpdateCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: bracketPK(bracketId),
        SK: bracketSK(),
      },
      UpdateExpression: "SET pointsConfig = :config",
      ExpressionAttributeValues: {
        ":config": config,
      },
    })
  );
}

/**
 * List all brackets a user belongs to.
 * Queries GSI1 for BracketMember items (GSI1PK = USER#{email}),
 * then batch-gets the bracket META items.
 */
export async function listBracketsForUser(
  email: string
): Promise<Bracket[]> {
  // Step 1: Query GSI1 for all BracketMember items for this user
  const memberResult = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: "GSI1",
      KeyConditionExpression: "GSI1PK = :pk",
      ExpressionAttributeValues: {
        ":pk": memberGSI1PK(email),
      },
    })
  );

  const memberItems = memberResult.Items ?? [];
  if (memberItems.length === 0) return [];

  // Step 2: Extract bracketIds from GSI1SK values (format: BRACKET#{bracketId})
  const bracketIds = memberItems.map((item) => {
    const gsi1sk: string = item.GSI1SK;
    return gsi1sk.replace("BRACKET#", "");
  });

  // Step 3: Batch-get bracket META items (DynamoDB allows max 100 keys per batch)
  const brackets: Bracket[] = [];
  const BATCH_SIZE = 100;

  for (let i = 0; i < bracketIds.length; i += BATCH_SIZE) {
    const batch = bracketIds.slice(i, i + BATCH_SIZE);
    const keys = batch.map((id) => ({
      PK: bracketPK(id),
      SK: bracketSK(),
    }));

    const batchResult = await docClient.send(
      new BatchGetCommand({
        RequestItems: {
          [TABLE_NAME]: { Keys: keys },
        },
      })
    );

    const items = batchResult.Responses?.[TABLE_NAME] ?? [];
    for (const item of items) {
      brackets.push({
        bracketId: item.bracketId,
        name: item.name,
        adminEmail: item.adminEmail,
        locked: item.locked,
        lockedAt: item.lockedAt,
        groupStageLocked: item.groupStageLocked ?? false,
        groupStageLockedAt: item.groupStageLockedAt ?? null,
        pointsConfig: normalizePointsConfig(item.pointsConfig),
        createdAt: item.createdAt,
      } as Bracket);
    }
  }

  return brackets;
}

/**
 * List all brackets in the system (for super_admin).
 * Scans for all items with SK = META (bracket metadata items).
 */
export async function listAllBrackets(): Promise<Bracket[]> {
  const result = await docClient.send(
    new ScanCommand({
      TableName: TABLE_NAME,
      FilterExpression: "SK = :sk",
      ExpressionAttributeValues: {
        ":sk": "META",
      },
    })
  );

  return (result.Items ?? []).map((item) => ({
    bracketId: item.bracketId,
    name: item.name,
    adminEmail: item.adminEmail,
    locked: item.locked,
    lockedAt: item.lockedAt,
    groupStageLocked: item.groupStageLocked ?? false,
    groupStageLockedAt: item.groupStageLockedAt ?? null,
    pointsConfig: normalizePointsConfig(item.pointsConfig),
    createdAt: item.createdAt,
  })) as Bracket[];
}

/**
 * Delete a bracket and ALL related data (members, predictions, leaderboard).
 * Queries all items with PK = BRACKET#{bracketId} and deletes them in batches.
 * Also deletes prediction items (PK = BRACKET#{bracketId}#USER#{email}).
 */
export async function deleteBracket(bracketId: string): Promise<void> {
  const pk = bracketPK(bracketId);

  // Step 1: Delete all items with PK = BRACKET#{bracketId} (meta, members, leaderboard)
  const bracketItems = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk",
      ExpressionAttributeValues: { ":pk": pk },
      ProjectionExpression: "PK, SK",
    })
  );

  const keysToDelete = (bracketItems.Items ?? []).map((item) => ({
    DeleteRequest: { Key: { PK: item.PK, SK: item.SK } },
  }));

  // Step 2: Find prediction items (PK starts with BRACKET#{bracketId}#USER#)
  const predPrefix = `BRACKET#${bracketId}#USER#`;
  const predItems = await docClient.send(
    new ScanCommand({
      TableName: TABLE_NAME,
      FilterExpression: "begins_with(PK, :prefix)",
      ExpressionAttributeValues: { ":prefix": predPrefix },
      ProjectionExpression: "PK, SK",
    })
  );

  for (const item of predItems.Items ?? []) {
    keysToDelete.push({ DeleteRequest: { Key: { PK: item.PK as string, SK: item.SK as string } } });
  }

  // Step 3: Batch delete (25 items per request)
  for (let i = 0; i < keysToDelete.length; i += 25) {
    const batch = keysToDelete.slice(i, i + 25);
    await docClient.send(
      new BatchWriteCommand({ RequestItems: { [TABLE_NAME]: batch } })
    );
  }
}
