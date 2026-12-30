// ============================================
// e2e/tests/fixtures.ts
// Données et gestes partagés par les tests de bout en bout.
//
// Aucun identifiant, libellé ni chemin n'est écrit dans un test : tout vient
// d'ici. Les comptes correspondent au jeu de données du seed (prisma/seed.ts),
// réinséré dans la base jetable avant chaque exécution. Un test qui échoue le
// fait pour une raison métier, pas parce qu'un libellé a bougé.
// ============================================
import type { Page } from "@playwright/test";

// Comptes du seed. Le marin se connecte par numéro et mot de passe (le mode
// démo et sa connexion par OTP ont été retirés) ; l'agent par adresse
// professionnelle et mot de passe.
export const COMPTES = {
  marin: {
    // Numéro local tel que saisi à l'écran ; l'application préfixe +225, ce
    // qui donne +2250701020304, le numéro de Kouassi Yao Jean dans le seed.
    telephone: "07 01 02 03 04",
    motDePasse: "Marin2026!",
  },
  // Agent instructeur de la DGAM : voit et instruit les demandes.
  agentDgam: {
    email: "m.kone@dgam.ci",
    motDePasse: "Pgmi2026!",
  },
  // Agent de l'ARSTM : autorité de formation, pas la DGAM. Il sert à vérifier
  // qu'une autorité ne voit pas les dossiers d'une autre.
  agentArstm: {
    email: "formation@arstm.ci",
    motDePasse: "Pgmi2026!",
  },
} as const;

// Nouveau marin, pour le parcours d'inscription. Le numéro est distinct de
// celui du compte seedé : deux tests ne doivent pas se disputer le même
// dossier. Le marin choisit son mot de passe à l'inscription.
export const NOUVEAU_MARIN = {
  prenom: "Koffi",
  nom: "Adjoumani",
  dateNaissance: "1990-04-17",
  lieuNaissance: "Sassandra",
  nationalite: "Ivoirienne",
  piece: "CI00987654",
  region: "Abidjan",
  telephone: "07 55 66 77 88",
  motDePasse: "Marin2026!",
} as const;

// Chemins des écrans, repris de App.tsx. Les disperser dans les tests
// garantirait qu'un changement de route en casse plusieurs sans qu'on sache
// lesquels.
export const CHEMINS = {
  // Espace public et authentification
  verification: "/verification",
  connexionMarin: "/connexion",
  inscription: "/inscription",
  connexionAgent: "/agent/connexion",

  // Espace marin
  accueil: "/accueil",
  documents: "/documents",
  releve: "/releve",
  demandes: "/demandes",
  nouvelleDemande: "/demandes/nouvelle",
  serviceMer: "/service-mer",
  conformite: "/conformite",
  formations: "/formations",

  // Espace agent
  agentTableauBord: "/agent",
  agentDemandes: "/agent/demandes",
  agentMarins: "/agent/marins",
  agentVerifications: "/agent/verifications",
  agentArstm: "/agent/arstm",
  agentJournal: "/agent/journal",
  agentReferentiels: "/agent/referentiels",
} as const;

// Connexion d'un marin par numéro et mot de passe.
//
// Le geste est écrit une fois : chaque test qui a besoin d'un marin
// authentifié l'appelle, au lieu de recopier la séquence et de diverger.
export async function connecterMarin(
  page: Page,
  compte: { telephone: string; motDePasse: string } = COMPTES.marin,
): Promise<void> {
  await page.goto(CHEMINS.connexionMarin);

  await page.getByLabel(/Numéro de téléphone/i).fill(compte.telephone);
  await page.getByLabel(/Mot de passe/i).fill(compte.motDePasse);
  await page.getByRole("button", { name: /^Se connecter$/i }).click();

  // L'attente porte sur la sortie de l'écran de connexion, pas sur un délai :
  // c'est le seul signal fiable que la session est ouverte.
  await page.waitForURL(function (url) {
    return !url.pathname.includes("connexion");
  });
}

// Connexion d'un agent (DGAM par défaut).
export async function connecterAgent(
  page: Page,
  compte: { email: string; motDePasse: string } = COMPTES.agentDgam,
): Promise<void> {
  await page.goto(CHEMINS.connexionAgent);

  await page.getByLabel(/Adresse professionnelle|Courriel|E-?mail/i).fill(compte.email);
  await page.getByLabel(/Mot de passe/i).fill(compte.motDePasse);
  await page.getByRole("button", { name: /^Se connecter$/i }).click();

  await page.waitForURL(function (url) {
    return !url.pathname.includes("connexion");
  });
}

// Vrai si l'écran affiche un refus d'accès plutôt que le contenu demandé.
// Deux formes sont acceptées : un message d'interdiction, ou une redirection
// hors de l'écran visé. Les deux sont des refus valables ; exiger une forme
// précise rendrait le test dépendant d'un choix d'interface qui peut évoluer.
export async function accesRefuse(page: Page, cheminVise: string): Promise<boolean> {
  const redirige = !new URL(page.url()).pathname.startsWith(cheminVise);
  if (redirige) return true;

  const messageRefus = page.getByText(/accès refusé|non autorisé|habilitation|interdit/i);
  return (await messageRefus.count()) > 0;
}