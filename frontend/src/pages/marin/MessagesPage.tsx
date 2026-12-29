// ============================================
// pages/marin/MessagesPage.tsx
// Messagerie du marin avec la DGAM (ticket 23) : liste des fils, ouverture
// d'un fil, réponse. Le fil ouvert et la liste se rafraîchissent en direct.
// ============================================
import { useCallback, useEffect, useState } from "react";
import { t, libelle } from "../../i18n/index.js";
import { api } from "../../lib/apiClient.js";
import { Card, EtatVide } from "../../components/atoms/Card.js";
import { BadgeStatut } from "../../components/atoms/Badge.js";
import { Button } from "../../components/atoms/Button.js";
import { Icone } from "../../components/atoms/Icone.js";
import { InputField, TextAreaField } from "../../components/atoms/Field.js";
import { Alerte, EtatChargement } from "../../components/atoms/Feedback.js";
import { EnteteEcran } from "../../components/layouts/EnteteEcran.js";
import { useFluxTempsReel } from "../../hooks/useFluxTempsReel.js";
import { EVENEMENTS_ECRAN } from "../../lib/evenements.js";
import { dateCourte } from "../../lib/format.js";
import type { ConversationResume, ConversationDetail } from "../../types/conversations.js";

const CONVERSATION_OUVERTE = "OPEN";

export function MessagesPage() {
  const [liste, setListe] = useState<ConversationResume[] | null>(null);
  const [selection, setSelection] = useState<ConversationDetail | null>(null);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  // Formulaire d'ouverture d'un nouveau fil
  const [nouveauOuvert, setNouveauOuvert] = useState(false);
  const [objet, setObjet] = useState("");
  const [premier, setPremier] = useState("");

  // Réponse dans le fil ouvert
  const [reponse, setReponse] = useState("");

  const chargerListe = useCallback(function () {
    return api
      .get<ConversationResume[]>("/api/conversations/me")
      .then(setListe)
      .catch(function () { setErreur(t.commun.erreurReseau); });
  }, []);

  useEffect(function () {
    void chargerListe();
  }, [chargerListe]);

  // Un nouveau message rafraîchit la liste, et le fil ouvert s'il est concerné.
  useFluxTempsReel({
    evenements: EVENEMENTS_ECRAN.MESSAGES_MARIN,
    surEvenement: function () {
      void chargerListe();
      if (selection) void rouvrir(selection.id);
    },
  });

  async function rouvrir(conversationId: string) {
    try {
      const fil = await api.get<ConversationDetail>(`/api/conversations/me/${conversationId}`);
      setSelection(fil);
    } catch {
      setErreur(t.commun.erreurReseau);
    }
  }

  async function ouvrirFil(conversationId: string) {
    setErreur("");
    await rouvrir(conversationId);
    void chargerListe();
  }

  async function ouvrirNouveau() {
    setErreur("");
    setEnvoi(true);
    try {
      await api.post("/api/conversations/me", { subject: objet, body: premier });
      setObjet("");
      setPremier("");
      setNouveauOuvert(false);
      await chargerListe();
    } catch {
      setErreur(t.commun.erreurReseau);
    } finally {
      setEnvoi(false);
    }
  }

  async function repondre() {
    if (!selection) return;
    setErreur("");
    setEnvoi(true);
    try {
      await api.post(`/api/conversations/me/${selection.id}/messages`, { body: reponse });
      setReponse("");
      await rouvrir(selection.id);
      void chargerListe();
    } catch {
      setErreur(t.commun.erreurReseau);
    } finally {
      setEnvoi(false);
    }
  }

  if (!liste) return <EtatChargement erreur={erreur} surReessai={chargerListe} />;

  // ---- Vue d'un fil ouvert ----
  if (selection) {
    const clos = selection.status !== CONVERSATION_OUVERTE;
    return (
      <div>
        <EnteteEcran titre={selection.subject} />
        <div className="space-y-4">
          <button type="button" onClick={function () { setSelection(null); }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ardoise hover:text-navy">
            <Icone nom="retour" taille={16} />{t.messages.retour}
          </button>

          {erreur && <Alerte ton="erreur">{erreur}</Alerte>}

          <Card className="space-y-3">
            {selection.messages.map(function (message) {
              const deMoi = message.senderType === "MARIN";
              return (
                <div key={message.id} className={`flex ${deMoi ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-xl px-3 py-2 ${deMoi ? "bg-navy text-white" : "bg-fond text-navy"}`}>
                    <p className="text-[10px] font-semibold opacity-70">
                      {deMoi ? t.messages.vous : t.messages.dgam}
                    </p>
                    <p className="whitespace-pre-wrap text-[13px]">{message.body}</p>
                    <p className="mt-0.5 text-[9px] opacity-60">{dateCourte(message.createdAt)}</p>
                  </div>
                </div>
              );
            })}
          </Card>

          {clos ? (
            <Alerte ton="info">{t.messages.filClos}</Alerte>
          ) : (
            <Card className="space-y-3">
              <TextAreaField label={t.messages.votreMessage} placeholder={t.messages.messagePlaceholder}
                value={reponse} onChange={function (e) { setReponse(e.target.value); }} />
              <Button pleineLargeur chargement={envoi} disabled={reponse.trim().length === 0}
                onClick={repondre}>
                {t.messages.repondre}
              </Button>
            </Card>
          )}
        </div>
      </div>
    );
  }

  // ---- Liste des fils ----
  return (
    <div>
      <EnteteEcran titre={t.messages.titreMarin} />
      <div className="space-y-4">
        {erreur && <Alerte ton="erreur">{erreur}</Alerte>}

        <button type="button" onClick={function () { setNouveauOuvert(!nouveauOuvert); }}
          className="w-full rounded-xl border-[1.5px] border-dashed border-navy bg-fond py-3.5 text-sm font-semibold text-navy transition-colors hover:bg-navy-soft">
          {nouveauOuvert ? t.commun.annuler : (
            <span className="inline-flex items-center justify-center gap-2">
              <Icone nom="nouvelleDemande" taille={16} />{t.messages.nouvelle}
            </span>
          )}
        </button>

        {nouveauOuvert && (
          <Card className="space-y-3">
            <InputField label={t.messages.objet} placeholder={t.messages.objetPlaceholder}
              value={objet} onChange={function (e) { setObjet(e.target.value); }} obligatoire />
            <TextAreaField label={t.messages.premierMessage} placeholder={t.messages.messagePlaceholder}
              value={premier} onChange={function (e) { setPremier(e.target.value); }} obligatoire />
            <Button pleineLargeur chargement={envoi}
              disabled={objet.trim().length < 3 || premier.trim().length === 0}
              onClick={ouvrirNouveau}>
              {t.messages.envoyer}
            </Button>
          </Card>
        )}

        {liste.length === 0 ? <EtatVide message={t.messages.aucune} /> : (
          <div className="space-y-2.5">
            {liste.map(function (fil) {
              return (
                <Card key={fil.id} className="cursor-pointer p-3.5 transition-colors hover:bg-fond"
                  onClick={function () { void ouvrirFil(fil.id); }}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy">{fil.subject}</p>
                      <p className="mt-0.5 truncate text-[12px] text-ardoise">{fil.dernierMessage}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <BadgeStatut statut={fil.status} libelle={libelle(t.messages.statut, fil.status)} />
                      {fil.nonLus > 0 && (
                        <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-orange-ci px-1.5 text-[10px] font-bold text-white">
                          {fil.nonLus}
                        </span>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}