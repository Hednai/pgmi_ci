// ============================================
// __tests__/fichierPublic.test.ts
// Lecture de l'espace public des pieces jointes.
//
// Les photos de profil sont affichees par une balise <img>, qui ne porte
// aucun en-tete Authorization, et par la page publique de verification, dont
// le lecteur n'a aucun compte. Elles doivent donc se lire sans jeton, alors
// que tout le reste de /uploads reste ferme.
//
// Prisma est remplace par un double : la route publique ne touche pas la
// base, et le test ne doit pas exiger une connexion.
// ============================================
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import express from "express";
import request from "supertest";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";

// Double de Prisma, pose avant tout import de la route : sans lui, le client
// non genere ferait echouer le chargement du module.
vi.mock("../lib/prisma.js", () => ({
  prisma: {
    renewalRequest: { findUnique: vi.fn().mockResolvedValue(null) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  },
}));

// Force la delivrance sur le disque local, quel que soit le STORAGE_PROVIDER
// de l'environnement. Le test ecrit ses fichiers sur disque, pas sur un
// stockage distant : sans ce double, la route redirigerait vers une URL
// signee et les en-tetes de la reponse seraient ceux du stockage distant.
vi.mock("../services/storage/storage.service.js", () => ({
  storage: { urlDeLecture: null },
}));

const { filesRouter } = await import("../features/files/files.route.js");
const { default: errorHandler } = await import("../middleware/errorHandler.js");
const { STOCKAGE } = await import("../config/constants.js");

// La route resout ses chemins depuis le dossier de travail du processus.
const RACINE_UPLOADS = resolve(process.cwd(), "uploads");
const DOSSIER_PHOTO = join(RACINE_UPLOADS, "public", "marins", "marin-test");
const DOSSIER_PRIVE = join(RACINE_UPLOADS, "marins", "marin-test", "documents");

// En-tete d'un PNG d'un pixel : la route deduit le type MIME de l'extension,
// le contenu n'a pas besoin d'etre une vraie image.
const CONTENU = Buffer.from("89504e470d0a1a0a", "hex");

const app = express();
app.use("/uploads", filesRouter);
app.use(errorHandler);

beforeAll(async () => {
  await mkdir(DOSSIER_PHOTO, { recursive: true });
  await writeFile(join(DOSSIER_PHOTO, "photo.png"), CONTENU);
  await mkdir(DOSSIER_PRIVE, { recursive: true });
  await writeFile(join(DOSSIER_PRIVE, "livret.pdf"), CONTENU);
});

afterAll(async () => {
  await rm(RACINE_UPLOADS, { recursive: true, force: true });
});

describe("Espace public des pieces jointes", () => {
  // Le defaut du ticket 75 : la photo partait en 401 des que le stockage
  // n'etait plus servi en statique, et le navigateur affichait une image
  // brisee.
  it("sert une photo de profil sans jeton", async () => {
    const reponse = await request(app).get("/uploads/public/marins/marin-test/photo.png");

    expect(reponse.status).toBe(200);
    expect(reponse.headers["content-type"]).toContain("image/png");
  });

  // Le cache est autorise sur l'espace public, a l'inverse des pieces
  // d'identite : un inspecteur rescanne le meme QR plusieurs fois.
  it("autorise la mise en cache de la photo", async () => {
    const reponse = await request(app).get("/uploads/public/marins/marin-test/photo.png");

    expect(reponse.headers["cache-control"]).toBe(
      `public, max-age=${STOCKAGE.CACHE_OBJET_SECONDES}`,
    );
    expect(reponse.headers["x-content-type-options"]).toBe("nosniff");
  });

  // Rien d'autre ne s'ouvre : l'espace prive reste ferme sans jeton.
  it("refuse une piece privee sans jeton", async () => {
    const reponse = await request(app).get(
      "/uploads/marins/marin-test/documents/livret.pdf",
    );

    expect(reponse.status).toBe(401);
  });

  // Remontee de dossier : le prefixe public ne doit pas devenir une porte
  // vers le reste du disque.
  it("refuse une remontee de dossier depuis l'espace public", async () => {
    const reponse = await request(app)
      .get("/uploads/public/..%2f..%2fetc/passwd")
      .redirects(0);

    expect(reponse.status).toBeGreaterThanOrEqual(400);
    expect(reponse.status).not.toBe(200);
  });

  // Le prefixe seul ne designe aucun fichier.
  it("refuse le prefixe public sans nom de fichier", async () => {
    const reponse = await request(app).get("/uploads/public/");

    expect(reponse.status).not.toBe(200);
  });
});