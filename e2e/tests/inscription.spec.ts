// ============================================
// e2e/tests/inscription.spec.ts
// Création d'un dossier marin, du formulaire au dossier créé.
//
// C'est le premier contact d'un marin avec la plateforme, et souvent le seul
// écran qu'il remplira en entier. Un champ obligatoire qui ne se signale pas,
// un bouton qui reste inactif sans dire pourquoi, et le marin abandonne pour
// retourner au guichet : exactement ce que la plateforme doit éviter.
//
// Contrairement aux tests unitaires, ce parcours frappe la vraie API : la
// création écrit réellement un marin en base. Le marin choisit son numéro et
// son mot de passe ici ; ce sont ses identifiants de connexion (le mode démo,
// qui escamotait cette étape, a été retiré).
// ============================================
import { test, expect } from "@playwright/test";
import { CHEMINS, NOUVEAU_MARIN } from "./fixtures.js";

// Numéro local unique par exécution. Deux projets (chromium et mobile) jouent
// ce test en parallèle contre la même base : un numéro fixe déclencherait un
// « numéro déjà utilisé ». Dix chiffres, préfixe 07, comme un vrai numéro.
function telephoneUnique(): string {
  return `07${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;
}

test.describe("inscription d'un marin", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(CHEMINS.inscription);
  });

  test("annonce que le dossier sera activé au guichet", async ({ page }) => {
    // Le marin doit savoir, avant de remplir, que la création ne vaut pas
    // activation et que son matricule viendra plus tard.
    await expect(page.getByText(/guichet DGAM/i)).toBeVisible();
    await expect(page.getByText(/matricule/i).first()).toBeVisible();
  });

  test("crée le dossier à partir d'un formulaire complet", async ({ page }) => {
    // Identifiants de connexion : numéro unique et mot de passe confirmé.
    await page.getByLabel(/Numéro de téléphone/i).fill(telephoneUnique());
    await page.getByLabel(/^Mot de passe/i).fill(NOUVEAU_MARIN.motDePasse);
    await page.getByLabel(/Confirmer le mot de passe/i).fill(NOUVEAU_MARIN.motDePasse);

    // Identité, telle que déclarée à l'inscription (vérifiée plus tard au
    // guichet, R1).
    await page.getByLabel(/^Prénoms/i).fill(NOUVEAU_MARIN.prenom);
    await page.getByLabel(/^Nom/i).fill(NOUVEAU_MARIN.nom);
    await page.getByLabel(/Date de naissance/i).fill(NOUVEAU_MARIN.dateNaissance);
    await page.getByLabel(/Lieu de naissance/i).fill(NOUVEAU_MARIN.lieuNaissance);
    await page.getByLabel(/Nationalité/i).fill(NOUVEAU_MARIN.nationalite);
    await page.getByLabel(/Numéro CNI ou passeport/i).fill(NOUVEAU_MARIN.piece);
    await page.getByLabel(/Région de rattachement/i).fill(NOUVEAU_MARIN.region);

    await page.getByRole("button", { name: /Créer mon dossier/i }).click();

    // Succès réel : l'API crée le dossier, ouvre la session et renvoie le
    // marin sur son accueil. On attend l'accueil, pas seulement la sortie de
    // l'inscription : c'est la preuve que la session est bien ouverte.
    await page.waitForURL(function (url) {
      return url.pathname.startsWith(CHEMINS.accueil);
    });
  });

  test("refuse un formulaire incomplet sans laisser deviner", async ({ page }) => {
    // Seuls les prénoms sont renseignés : l'écran doit refuser et dire quoi,
    // sans passer à l'étape suivante.
    await page.getByLabel(/^Prénoms/i).fill(NOUVEAU_MARIN.prenom);
    await page.getByRole("button", { name: /Créer mon dossier/i }).click();

    // On reste sur l'écran, et un message apparaît. L'un sans l'autre serait
    // un échec : rester sans message laisse le marin bloqué sans savoir.
    await expect(page).toHaveURL(new RegExp(CHEMINS.inscription));
    await expect(
      page.getByText(/Format|caractères|identiques|obligatoire|requis|renseign/i).first(),
    ).toBeVisible();
  });

  test("permet de revenir à la connexion si le dossier existe déjà", async ({ page }) => {
    await page.getByRole("link", { name: /déjà un dossier|me connecter/i }).click();

    await expect(page).toHaveURL(new RegExp(CHEMINS.connexionMarin));
  });
});