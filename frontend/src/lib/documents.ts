// ============================================
// lib/documents.ts
// Regroupement des versions d'un document maritime.
//
// Un renouvellement approuvé laisse l'ancien document en base au statut
// REPLACED, en pointant vers son remplaçant. Affichés côte à côte, les deux
// se ressemblent et rien ne dit lequel fait foi : la version courante doit
// être seule dans la liste, les précédentes repliées sous elle. La règle est
// partagée par l'écran du marin et l'écran agent, pour qu'ils regroupent de
// la même façon.
// ============================================
import type { DocumentMaritime } from "../types/api.js";

export interface VersionsGroupees {
  // Documents à afficher, versions remplacées exclues
  courants: DocumentMaritime[];
  // Versions précédentes de chaque document courant, de la plus récente à la
  // plus ancienne
  versionsParDocument: Map<string, DocumentMaritime[]>;
}

export const regrouperVersions = (documents: DocumentMaritime[]): VersionsGroupees => {
  const parId = new Map(
    documents.map(function (document) {
      return [document.id, document];
    }),
  );

  const remplaces = documents.filter(function (document) {
    return (
      document.status === "REPLACED" &&
      document.replacedById &&
      parId.has(document.replacedById)
    );
  });

  // Index inverse : à quel document chaque version remplacée se rattache.
  // Plusieurs exemplaires peuvent désigner le même remplaçant, la délivrance
  // retirant tous les doublons en vigueur d'un coup.
  const precedentDe = new Map<string, DocumentMaritime[]>();
  remplaces.forEach(function (ancien) {
    const cible = ancien.replacedById as string;
    const liste = precedentDe.get(cible);
    if (liste) {
      liste.push(ancien);
    } else {
      precedentDe.set(cible, [ancien]);
    }
  });

  // Chaîne complète : un remplaçant peut lui-même avoir été remplacé.
  const chaine = (documentId: string): DocumentMaritime[] => {
    const directs = precedentDe.get(documentId) ?? [];
    return directs.flatMap(function (ancien) {
      return [ancien, ...chaine(ancien.id)];
    });
  };

  const idsRemplaces = new Set(
    remplaces.map(function (document) {
      return document.id;
    }),
  );

  // Une version remplacée dont le remplaçant est introuvable reste affichée :
  // mieux vaut un doublon qu'un document disparu.
  const courants = documents.filter(function (document) {
    return !idsRemplaces.has(document.id);
  });

  const versionsParDocument = new Map<string, DocumentMaritime[]>();
  courants.forEach(function (document) {
    const precedentes = chaine(document.id);
    if (precedentes.length > 0) versionsParDocument.set(document.id, precedentes);
  });

  return { courants, versionsParDocument };
};