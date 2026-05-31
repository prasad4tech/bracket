import { PutCommand, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "./client.js";
import { userPK, userSK, userGSI1PK, userGSI1SK } from "./keys.js";
import type { User } from "@worldcup/shared";

export async function createUser(user: User): Promise<void> {
  await docClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: {
        PK: userPK(user.email),
        SK: userSK(),
        GSI1PK: userGSI1PK(user.role),
        GSI1SK: userGSI1SK(user.email),
        email: user.email,
        name: user.name,
        picture: user.picture,
        role: user.role,
        createdAt: user.createdAt,
      },
    })
  );
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const result = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: {
        PK: userPK(email),
        SK: userSK(),
      },
    })
  );

  if (!result.Item) return null;

  return {
    email: result.Item.email,
    name: result.Item.name,
    picture: result.Item.picture,
    role: result.Item.role,
    createdAt: result.Item.createdAt,
  } as User;
}

export async function getUsersByRole(role: string): Promise<User[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: "GSI1",
      KeyConditionExpression: "GSI1PK = :pk",
      ExpressionAttributeValues: {
        ":pk": userGSI1PK(role),
      },
    })
  );

  return (result.Items ?? []).map((item) => ({
    email: item.email,
    name: item.name,
    picture: item.picture,
    role: item.role,
    createdAt: item.createdAt,
  })) as User[];
}
