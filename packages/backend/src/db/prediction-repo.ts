import { BatchWriteCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "./client.js";
import { predictionPK, predictionSK } from "./keys.js";
import type { Prediction } from "@worldcup/shared";

/**
 * Save (create or overwrite) predictions for a user in a bracket.
 * Uses BatchWriteCommand with PutRequest items. DynamoDB batch write
 * supports a maximum of 25 items per request, so the predictions array
 * is chunked into batches of 25.
 */
export async function savePredictions(
  bracketId: string,
  email: string,
  predictions: Prediction[]
): Promise<void> {
  const pk = predictionPK(bracketId, email);

  const putRequests = predictions.map((p) => {
    const item: Record<string, unknown> = {
      PK: pk,
      SK: predictionSK(p.matchId),
      matchId: p.matchId,
      team1Score: p.team1Score,
      team2Score: p.team2Score,
      predictedOutcome: p.predictedOutcome,
      updatedAt: p.updatedAt,
    };
    if (p.team1PenaltyScore !== undefined) {
      item.team1PenaltyScore = p.team1PenaltyScore;
    }
    if (p.team2PenaltyScore !== undefined) {
      item.team2PenaltyScore = p.team2PenaltyScore;
    }
    return { PutRequest: { Item: item } };
  });

  // Chunk into batches of 25 (DynamoDB BatchWrite limit)
  for (let i = 0; i < putRequests.length; i += 25) {
    const batch = putRequests.slice(i, i + 25);
    await docClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE_NAME]: batch,
        },
      })
    );
  }
}

/**
 * Retrieve all predictions for a user in a bracket.
 * Queries PK = BRACKET#{bracketId}#USER#{email} with SK begins_with "PRED#".
 */
export async function getPredictions(
  bracketId: string,
  email: string
): Promise<Prediction[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
      ExpressionAttributeValues: {
        ":pk": predictionPK(bracketId, email),
        ":skPrefix": "PRED#",
      },
    })
  );

  return (result.Items ?? []).map((item) => {
    const base: Prediction = {
      matchId: item.matchId,
      team1Score: item.team1Score,
      team2Score: item.team2Score,
      predictedOutcome: item.predictedOutcome,
      updatedAt: item.updatedAt,
    };
    if (item.team1PenaltyScore !== undefined) {
      base.team1PenaltyScore = item.team1PenaltyScore;
    }
    if (item.team2PenaltyScore !== undefined) {
      base.team2PenaltyScore = item.team2PenaltyScore;
    }
    return base;
  });
}
