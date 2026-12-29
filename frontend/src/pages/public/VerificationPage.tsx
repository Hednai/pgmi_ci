// ============================================
// VerificationPage.tsx
// Page publique de vérification par QR code.
//
// Accessible sans authentification : un inspecteur scanne le QR, la page
// affiche l'état du document ou du mouvement sans exposer le dossier
// complet du marin. L'URL contient le code de vérification ; la page
// l'envoie à l'API publique et affiche la réponse brute.
// ============================================

import { useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../../lib/apiClient";
import { t } from "../../i18n/index";
import { urlPublique } from "../../lib/fichiers";
import type { ResultatVerification } from "../../types/api";

export function VerificationPage() {
  const { code: codeUrl } = useParams<{ code: string }>();

  const [code, setCode] = useState(codeUrl ?? "");
  const [resultat, setResultat] = useState<ResultatVerification | null>(null);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  // Lancement automatique si le code est dans l'URL
  useState(() => {
    if (codeUrl) verifier(codeUrl);
  });

  async function verifier(valeur: string) {
    if (!valeur.trim()) return;
    setChargement(true);
    setErreur(null);
    setResultat(null);
    try {
      const res = await api.get<ResultatVerification>(
        `/api/verification/${encodeURIComponent(valeur.trim())}`
      );
      setResultat(res);
    } catch {
      setErreur(t.commun.erreurReseau);
    } finally {
      setChargement(false);
    }
  }

  return (
    <main className="verification-page">
      <header className="verification-header">
        <h1>{t.verification.titre}</h1>
        <p>{t.commun.nomComplet}</p>
      </header>

      {/* Saisie manuelle du code */}
      <form
        className="verification-form"
        onSubmit={(e) => {
          e.preventDefault();
          verifier(code);
        }}
      >
        <label htmlFor="code-input">{t.verification.codeSaisie}</label>
        <div className="input-group">
          <input
            id="code-input"
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
          />
          <button type="submit" disabled={chargement || !code.trim()}>
            {chargement ? t.commun.chargement : t.verification.verifier}
          </button>
        </div>
      </form>

      {/* Erreur réseau */}
      {erreur && <p className="verification-erreur">{erreur}</p>}

      {/* Résultat */}
      {resultat && (
        <section
          className={`verification-resultat ${resultat.valide ? "valide" : "invalide"}`}
        >
          <h2>
            {resultat.valide
              ? t.verification.valide
              : resultat.trouve
                ? t.verification.invalide
                : t.verification.inconnu}
          </h2>
          <p>{resultat.message}</p>

          {/* Photo du titulaire pour comparaison visuelle (R10) */}
          {(resultat.document?.photoUrl || resultat.mouvement?.photo || resultat.releve?.photo) && (
            <img
              className="verification-photo"
              src={urlPublique(
                resultat.document?.photoUrl ??
                  resultat.mouvement?.photo ??
                  resultat.releve?.photo
              )}
              alt={t.verification.photoAlt}
            />
          )}

          {/* Remplacement éventuel */}
          {resultat.remplacePar && (
            <p className="verification-remplacement">
              Document remplacé par : <strong>{resultat.remplacePar}</strong>
            </p>
          )}

          {/* Détail du document vérifié */}
          {resultat.document && (
            <dl className="verification-detail">
              <dt>{t.verification.document}</dt>
              <dd>
                {resultat.document.certificat} — {resultat.document.code}
              </dd>

              {resultat.document.numero && (
                <>
                  <dt>{t.documents.numero}</dt>
                  <dd>{resultat.document.numero}</dd>
                </>
              )}

              <dt>{t.verification.titulaire}</dt>
              <dd>
                {resultat.document.titulaire}
                {resultat.document.matricule &&
                  ` (${resultat.document.matricule})`}
              </dd>

              {resultat.document.fonction && (
                <>
                  <dt>{t.profil.fonction}</dt>
                  <dd>{resultat.document.fonction}</dd>
                </>
              )}

              {resultat.document.delivreLe && (
                <>
                  <dt>{t.documents.delivreLe}</dt>
                  <dd>{resultat.document.delivreLe}</dd>
                </>
              )}

              {resultat.document.expireLe && (
                <>
                  <dt>{t.documents.expireLe}</dt>
                  <dd>{resultat.document.expireLe}</dd>
                </>
              )}

              <dt>{t.verification.autorite}</dt>
              <dd>{resultat.document.autorite}</dd>
            </dl>
          )}

          {/* Détail du mouvement vérifié par QR */}
          {resultat.mouvement && (
            <dl className="verification-detail">
              <dt>{t.verification.navire}</dt>
              <dd>{resultat.mouvement.navire}</dd>

              {resultat.mouvement.typeNavire && (
                <>
                  <dt>{t.verification.typeNavire}</dt>
                  <dd>{resultat.mouvement.typeNavire}</dd>
                </>
              )}

              {resultat.mouvement.imo && (
                <>
                  <dt>{t.verification.imo}</dt>
                  <dd>{resultat.mouvement.imo}</dd>
                </>
              )}

              <dt>{t.verification.titulaire}</dt>
              <dd>
                {resultat.mouvement.titulaire}
                {resultat.mouvement.matricule &&
                  ` (${resultat.mouvement.matricule})`}
              </dd>

              {resultat.mouvement.fonction && (
                <>
                  <dt>{t.verification.fonction}</dt>
                  <dd>{resultat.mouvement.fonction}</dd>
                </>
              )}

              <dt>{t.verification.embarqueLe}</dt>
              <dd>{resultat.mouvement.embarqueLe}</dd>

              <dt>{t.verification.debarqueLe}</dt>
              <dd>{resultat.mouvement.debarqueLe}</dd>

              <dt>{t.verification.jours}</dt>
              <dd>{resultat.mouvement.jours}</dd>

              <dt>{t.verification.autorite}</dt>
              <dd>{resultat.mouvement.autorite}</dd>
            </dl>
          )}

          {/* Détail du relevé de navigation vérifié par QR */}
          {resultat.releve && (
            <dl className="verification-detail">
              <dt>{t.verification.reference}</dt>
              <dd>{resultat.releve.reference}</dd>

              <dt>{t.verification.titulaire}</dt>
              <dd>
                {resultat.releve.titulaire}
                {resultat.releve.matricule &&
                  ` (${resultat.releve.matricule})`}
              </dd>

              {resultat.releve.delivreLe && (
                <>
                  <dt>{t.verification.delivreLe}</dt>
                  <dd>{resultat.releve.delivreLe}</dd>
                </>
              )}

              <dt>{t.verification.totalJours}</dt>
              <dd>{resultat.releve.totalJours}</dd>

              <dt>{t.verification.nombreMouvements}</dt>
              <dd>{resultat.releve.mouvements}</dd>
            </dl>
          )}

          {/* Détail ligne à ligne des mouvements du relevé */}
          {resultat.releve && resultat.releve.detail.length > 0 && (
            <div className="verification-detail-mouvements">
              <p className="verification-sous-titre">{t.verification.detailMouvements}</p>
              <ul>
                {resultat.releve.detail.map((ligne, index) => (
                  <li key={index}>
                    {ligne.navire}
                    {ligne.fonction ? `, ${ligne.fonction}` : ""}, {ligne.embarqueLe} au{" "}
                    {ligne.debarqueLe}, {ligne.jours} {t.commun.jours}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </main>
  );
}