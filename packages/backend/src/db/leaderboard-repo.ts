import {
  QueryCommand,
  BatchWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "./client.js";
import { bracketPK, leaderboardSK } from "./keys.js";
import type { LeaderboardEntry } from "@worldcup/shared";

/**
 * Save leaderboard entries for a bracket.
 * First deletes all existing entries, then batch writes new ones.
 * SK = RANK#{email} ensures uniqueness (no duplicate key issues on ties).
 */
export async function saveLeaderboard(
  bracketId: string,
  entries: LeaderboardEntry[]
): Promise<void> {
  const pk = bracketPK(bracketId);

  // Step 1: Query existing leaderboard entries to delete them
  const existing = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
      ExpressionAttributeValues: {
        ":pk": pk,
        ":skPrefix": "RANK#",
      },
      ProjectionExpression: "PK, SK",
    })
  );

  const existingItems = existing.Items ?? [];

  // Step 2: Batch delete existing entries (chunks of 25)
  if (existingItems.length > 0) {
    const deleteRequests = existingItems.map((item) => ({
      DeleteRequest: {
        Key: { PK: item.PK, SK: item.SK },
      },
    }));

    for (let i = 0; i < deleteRequests.length; i += 25) {
      const batch = deleteRequests.slice(i, i + 25);
      await docClient.send(
        new BatchWriteCommand({
          RequestItems: { [TABLE_NAME]: batch },
        })
      );
    }
  }

  // Step 3: Batch write new leaderboard entries (chunks of 25)
  if (entries.length === 0) return;

  const putRequests = entries.map((entry) => ({
    PutRequest: {
      Item: {
        PK: pk,
        SK: leaderboardSK(entry.email),
        email: entry.email,
        name: entry.name,
        totalPoints: entry.totalPoints,
        correctResults: entry.correctResults,
        correctGoalDiffs: entry.correctGoalDiffs,
        correctScoreLines: entry.correctScoreLines,
        correctPenaltyWinners: entry.correctPenaltyWinners,
        correctPenaltyGoalDiffs: entry.correctPenaltyGoalDiffs,
        correctPenaltyScoreLines: entry.correctPenaltyScoreLines,
        rank: entry.rank,
      },
    },
  }));

  for (let i = 0; i < putRequests.length; i += 25) {
    const batch = putRequests.slice(i, i + 25);
    await docClient.send(
      new BatchWriteCommand({
        RequestItems: { [TABLE_NAME]: batch },
      })
    );
  }
}

/**
 * Retrieve the leaderboard for a bracket, sorted by rank.
 */
export async function getLeaderboard(
  bracketId: string
): Promise<LeaderboardEntry[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
      ExpressionAttributeValues: {
        ":pk": bracketPK(bracketId),
        ":skPrefix": "RANK#",
      },
    })
  );

  const entries = (result.Items ?? []).map((item) => ({
    email: item.email,
    name: item.name,
    totalPoints: item.totalPoints,
    correctResults: item.correctResults,
    correctGoalDiffs: item.correctGoalDiffs,
    correctScoreLines: item.correctScoreLines,
    correctPenaltyWinners: item.correctPenaltyWinners ?? 0,
    correctPenaltyGoalDiffs: item.correctPenaltyGoalDiffs ?? 0,
    correctPenaltyScoreLines: item.correctPenaltyScoreLines ?? 0,
    rank: item.rank,
  })) as LeaderboardEntry[];

  // Sort by rank since DynamoDB sorts by SK (email), not rank
  return entries.sort((a, b) => a.rank - b.rank);
}
