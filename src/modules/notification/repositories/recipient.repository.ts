import { prisma } from "../../../config/prisma";

export type Recipient = {
  id: string;
  email: string;
  name: string;
};

/**
 * Resolves notification recipients for a resource publication event.
 * Uses existing DB tables (User, _UserFollows) created by backend-system.
 * We use raw queries to avoid duplicating backend-system models in this service's schema.
 */
export const recipientRepository = {
  async getFollowersOfUser(userId: string): Promise<Recipient[]> {
    // Prisma implicit many-to-many relation name from backend schema: _UserFollows (A=following side, B=follower side)
    // In backend schema: "follows User[] @relation(\"UserFollows\")" and "following User[] @relation(\"UserFollows\")"
    // For a user who published (userId), followers are users who follow them.
    // We query safely with parameterized SQL.
    const rows = await prisma.$queryRaw<Recipient[]>`
      SELECT u."id", u."email", u."name"
      FROM "User" u
      INNER JOIN "_UserFollows" uf ON uf."A" = ${userId} AND uf."B" = u."id"
    `;
    return rows;
  },

  async getUserById(userId: string): Promise<Recipient | null> {
    const rows = await prisma.$queryRaw<Recipient[]>`
      SELECT "id", "email", "name" FROM "User" WHERE "id" = ${userId} LIMIT 1
    `;
    return rows[0] ?? null;
  },
};
