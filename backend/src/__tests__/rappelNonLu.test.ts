// ============================================
// __tests__/rappelNonLu.test.ts
// Regle de relance des notifications non lues (ticket 42).
//
// Le travail planifie relance par courriel un message reste non lu au-dela
// d'un delai, et une seule fois. La decision de ce qui est a relancer vit
// dans le domaine : elle est testee ici sans base de donnees.
// ============================================
import { describe, it, expect } from "vitest";
import {
  messagesARelancer,
  contenuRappel,
  type MessageMarin,
} from "../domain/notificationsMarin.js";

const JOUR_MS = 24 * 60 * 60 * 1000;
const MAINTENANT = new Date("2026-12-28T12:00:00.000Z");
const DELAI_MS = 7 * JOUR_MS;

// Fabrique un message avec des valeurs par defaut, pour ne faire varier que
// le champ teste.
const message = (surcharge: Partial<MessageMarin> = {}): MessageMarin => ({
  id: "n1",
  evenement: "REQUEST_APPROVED",
  contenu: "Votre demande a ete approuvee.",
  canaux: ["SMS"],
  lu: false,
  creeLe: new Date(MAINTENANT.getTime() - 10 * JOUR_MS),
  ...surcharge,
});

const options = (rappels: string[] = []) => ({
  maintenant: MAINTENANT,
  delaiMs: DELAI_MS,
  rappelsDejaEnvoyes: new Set(rappels),
});

describe("messagesARelancer, selection des messages a relancer", () => {
  // Cas nominal : non lu depuis plus de 7 jours, jamais relance.
  it("relance un message non lu assez ancien", () => {
    const resultat = messagesARelancer([message()], options());
    expect(resultat).toHaveLength(1);
  });

  // Un message deja lu ne doit jamais etre relance.
  it("ignore un message lu", () => {
    const resultat = messagesARelancer([message({ lu: true })], options());
    expect(resultat).toHaveLength(0);
  });

  // Un message non lu mais trop recent attend encore.
  it("ignore un message plus recent que le delai", () => {
    const recent = message({ creeLe: new Date(MAINTENANT.getTime() - 2 * JOUR_MS) });
    const resultat = messagesARelancer([recent], options());
    expect(resultat).toHaveLength(0);
  });

  // Deduplication : un rappel deja parti pour ce contenu interdit une
  // seconde relance.
  it("ignore un message deja relance", () => {
    const m = message();
    const resultat = messagesARelancer([m], options([contenuRappel(m.contenu)]));
    expect(resultat).toHaveLength(0);
  });

  // Borne : un message dont l'age egale exactement le delai est relance.
  it("relance un message pile au seuil du delai", () => {
    const pile = message({ creeLe: new Date(MAINTENANT.getTime() - DELAI_MS) });
    const resultat = messagesARelancer([pile], options());
    expect(resultat).toHaveLength(1);
  });

  // Le contenu de rappel garde le contenu d'origine et le distingue.
  it("prefixe le contenu d'origine", () => {
    expect(contenuRappel("Votre demande a ete approuvee.")).toBe(
      "Rappel. Votre demande a ete approuvee.",
    );
  });

  // Tri d'un lot mixte : seuls les non lus anciens non relances ressortent.
  it("filtre un lot mixte", () => {
    const lot = [
      message({ id: "a" }), // a relancer
      message({ id: "b", lu: true }), // lu
      message({ id: "c", creeLe: new Date(MAINTENANT.getTime() - JOUR_MS) }), // trop recent
      message({ id: "d", contenu: "Deja relance." }), // deja relance
    ];
    const resultat = messagesARelancer(lot, options([contenuRappel("Deja relance.")]));
    expect(resultat.map((m) => m.id)).toEqual(["a"]);
  });
});