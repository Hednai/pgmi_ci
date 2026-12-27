// ============================================
// __tests__/conformite.test.ts
// Bascule d'état d'un prérequis lorsqu'une demande est déjà en cours.
//
// Le moteur de conformité lit l'état d'un document ; cette fonction décide
// si une demande déjà déposée doit faire basculer cet état en attente, pour
// que le marin ne soit pas invité à recommencer une démarche qu'il a déjà
// entamée (ticket 87).
// ============================================
import { describe, it, expect, vi } from "vitest";

// La fonction testée est pure : elle ne touche pas la base. On neutralise le
// client Prisma pour que l'import du module ne tente pas de s'y connecter.
vi.mock("../lib/prisma.js", () => ({ prisma: {} }));

import {
  etatAvecDemandeEnCours,
  ETAT_PREREQUIS,
} from "../features/compliance/compliance.service.js";

describe("etatAvecDemandeEnCours", () => {
  it("fait passer un prérequis expiré en attente quand une demande est en cours", () => {
    expect(etatAvecDemandeEnCours(ETAT_PREREQUIS.EXPIRE, true)).toBe(ETAT_PREREQUIS.EN_ATTENTE);
  });

  it("fait passer un prérequis manquant en attente quand une demande est en cours", () => {
    expect(etatAvecDemandeEnCours(ETAT_PREREQUIS.MANQUANT, true)).toBe(ETAT_PREREQUIS.EN_ATTENTE);
  });

  it("laisse un prérequis valide inchangé même avec une demande en cours", () => {
    expect(etatAvecDemandeEnCours(ETAT_PREREQUIS.VALIDE, true)).toBe(ETAT_PREREQUIS.VALIDE);
  });

  it("laisse un prérequis bientôt expiré inchangé même avec une demande en cours", () => {
    expect(etatAvecDemandeEnCours(ETAT_PREREQUIS.BIENTOT_EXPIRE, true)).toBe(
      ETAT_PREREQUIS.BIENTOT_EXPIRE,
    );
  });

  it("laisse un prérequis expiré inchangé quand aucune demande n'est en cours", () => {
    expect(etatAvecDemandeEnCours(ETAT_PREREQUIS.EXPIRE, false)).toBe(ETAT_PREREQUIS.EXPIRE);
  });
});