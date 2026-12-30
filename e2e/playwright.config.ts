// ============================================
// e2e/playwright.config.ts
// Tests de bout en bout du parcours PGMI, contre un vrai backend.
//
// Les tests unitaires vérifient des règles isolées. Ils ne vérifient pas
// qu'un marin se connecte, dépose ses pièces, qu'un agent de la DGAM les
// approuve, et que l'écran du marin se met à jour sans rechargement. Ce
// dernier point demande deux navigateurs en parallèle : il ne peut être
// vérifié qu'ici.
//
// Le mode démonstration ayant été retiré du frontend, la suite s'exerce
// désormais contre la vraie chaîne : navigateur vers API Express vers
// PostgreSQL. Playwright démarre lui-même le backend (base poussée puis
// seedée, puis l'API) et l'aperçu du frontend pointé sur ce backend. Rien
// n'est mocké : c'est le seul moyen de prouver le temps réel (SSE) et les
// règles serveur de bout en bout. La base est jetable : fournie par le
// service PostgreSQL de la CI, ou une base locale dédiée en développement,
// jamais la base de travail.
// ============================================
import { defineConfig, devices } from "@playwright/test";

// Port de l'aperçu Vite du frontend et port de l'API backend. Déclarés une
// fois, réutilisés par les serveurs et par les adresses de base.
const PORT_FRONT = Number(process.env.PORT_E2E ?? 4173);
const PORT_API = Number(process.env.PORT_API_E2E ?? 4000);
const ADRESSE = `http://127.0.0.1:${PORT_FRONT}`;
const ADRESSE_API = `http://127.0.0.1:${PORT_API}`;

// Base jetable. En CI, le service PostgreSQL fournit DATABASE_URL_E2E ; en
// local, on retombe sur une base dédiée aux tests, jamais celle de travail.
const DATABASE_URL =
  process.env.DATABASE_URL_E2E ??
  "postgresql://postgres:postgres@127.0.0.1:5432/pgmi_e2e";

// Secret de test uniquement : 32 caractères minimum exigés par la validation
// d'environnement. Jamais utilisé en production, qui a ses propres secrets.
const SECRET_TEST = "secret-e2e-pgmi-non-production-0001";

// Environnement du backend de test : tout en local, console et sandbox,
// aucun service externe. EXPOSE_OTP_IN_RESPONSE permet aux tests de lire le
// code du parcours « mot de passe oublié » directement dans la réponse HTTP.
const ENV_BACKEND: Record<string, string> = {
  NODE_ENV: "test",
  PORT: String(PORT_API),
  DATABASE_URL,
  FRONTEND_URL: ADRESSE,
  PUBLIC_VERIFY_URL: `${ADRESSE_API}/v`,
  JWT_ACCESS_SECRET: SECRET_TEST,
  JWT_REFRESH_SECRET: SECRET_TEST,
  QR_SIGNING_SECRET: SECRET_TEST,
  SMS_PROVIDER: "console",
  WHATSAPP_PROVIDER: "console",
  EMAIL_PROVIDER: "console",
  PAYMENT_PROVIDER: "sandbox",
  STORAGE_PROVIDER: "local",
  EXPOSE_OTP_IN_RESPONSE: "true",
  // Jeton exigé par la garde du seed : il accepte la remise à zéro des tables
  // métier de la base jetable avant de réinsérer le jeu de données.
  SEED_CONFIRME: "vider-et-reinserer",
};

export default defineConfig({
  testDir: "./tests",

  // Chaque test est indépendant : il ouvre ses propres contextes de
  // navigateur et ne partage aucun état avec les autres.
  fullyParallel: true,

  // Un test marqué .only oublié ne doit pas réduire la couverture en silence
  forbidOnly: Boolean(process.env.CI),

  // Une seule reprise en intégration continue : elle absorbe la lenteur des
  // exécuteurs partagés sans masquer un test réellement instable.
  retries: process.env.CI ? 1 : 0,

  // Un seul exécuteur en CI : les exécuteurs gratuits ont deux coeurs, et un
  // backend partagé rend la parallélisation des écritures imprévisible.
  workers: process.env.CI ? 1 : undefined,

  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],

  use: {
    baseURL: ADRESSE,
    // Trace conservée seulement à la première reprise : volumineuse, elle n'a
    // d'intérêt que sur un échec.
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "off",
    // Les réseaux ivoiriens étant lents, les écrans tolèrent l'attente. Les
    // délais sont donc larges, mais bornés.
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Le cahier des charges impose le mobile d'abord : au moins un parcours
      // doit être vérifié sur un format téléphone.
      name: "mobile",
      use: { ...devices["Pixel 5"] },
    },
  ],

  // Deux serveurs démarrés par Playwright. Le backend génère son client
  // Prisma, pousse le schéma, seede la base jetable, puis lance l'API : son
  // /health ne répond qu'une fois cette chaîne terminée, ce qui synchronise
  // les tests sur une base prête. Le frontend est servi en aperçu, pointé sur
  // ce backend via VITE_API_URL.
  webServer: [
    {
      command:
        "npm run db:generate && npm run db:push && npm run db:seed && npx tsx src/server.ts",
      cwd: "../backend",
      url: `${ADRESSE_API}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: ENV_BACKEND,
    },
    {
      command: `npm run build && npm run preview -- --port ${PORT_FRONT} --strictPort`,
      cwd: "../frontend",
      url: ADRESSE,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        // Sans mode démo, le frontend a besoin d'une vraie API : VITE_API_URL
        // est préfixée à chaque appel /api du client.
        VITE_API_URL: ADRESSE_API,
      },
    },
  ],
});