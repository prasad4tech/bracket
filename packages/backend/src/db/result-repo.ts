import { PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "./client.js";
import { globalResultsPK, resultSK } from "./keys.js";
import type { MatchResult } from "@worldcup/shared";

/**
 * Save (create or overwrite) a global match result.
 * PK = GLOBAL#RESULTS, SK = RESULT#{matchId}
 */
export async function saveResult(result: MatchResult): Promise<void> {
  const item: Record<string, unknown> = {
    PK: globalResultsPK(),
    SK: resultSK(result.matchId),
    matchId: result.matchId,
    team1Score: result.team1Score,
    team2Score: result.team2Score,
    outcome: result.outcome,
    enteredBy: result.enteredBy,
    enteredAt: result.enteredAt,
  };
  if (result.team1PenaltyScore !== undefined) {
    item.team1PenaltyScore = result.team1PenaltyScore;
  }
  if (result.team2PenaltyScore !== undefined) {
    item.team2PenaltyScore = result.team2PenaltyScore;
  }
  await docClient.send(
    new PutCommand({ TableName: TABLE_NAME, Item: item }),
  );
}

/**
 * Retrieve all global match results.
 * Queries PK = GLOBAL#RESULTS with SK begins_with "RESULT#".
 */
export async function getResults(): Promise<MatchResult[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
      ExpressionAttributeValues: {
        ":pk": globalResultsPK(),
        ":skPrefix": "RESULT#",
      },
    })
  );

  return (result.Items ?? []).map((item) => {
    const base: MatchResult = {
      matchId: item.matchId,
      team1Score: item.team1Score,
      team2Score: item.team2Score,
      outcome: item.outcome,
      enteredBy: item.enteredBy,
      enteredAt: item.enteredAt,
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
