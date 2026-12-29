// ============================================
// pages/agent/ConversationsAgentPage.tsx
// File des conversations côté DGAM (ticket 23) : fils assignés et partagés,
// ouverture d'un fil, réponse, clôture. Rafraîchi en direct.
// ============================================
import { useCallback, useEffect, useState } from "react";
import { t, libelle } from "../../i18n/index.js";
import { api } from "../../lib/apiClient.js";
import { Card, EtatVide } from "../../components/atoms/Card.js";
import { BadgeStatut } from "../../components/atoms/Badge.js";
import { Button } from "../../components/atoms/Button.js";
import { Icone } from "../../components/atoms/Icone.js";
import { TextAreaField } from "../../components/atoms/Field.js";
import { Alerte, EtatChargement } from "../../components/atoms/Feedback.js";
import { EnteteAgent, BarreFiltres } from "../../components/layouts/EnteteAgent.js";
import { useFluxTempsReel } from "../../hooks/useFluxTempsReel.js";
import { EVENEMENTS_ECRAN } from "../../lib/evenements.js";
import { dateCourte, initiales } from "../../lib/format.js";
import type { ConversationResume, ConversationDetail } from "../../types/conversations.js";

const CONVERSATION_OUVERTE = "OPEN";

const FILTRES = [
  { valeur: "OPEN", libelle: t.messages.filtreOuvertes },
  { valeur: "CLOSED", libelle: t.messages.filtreCloses },
  { valeur: "", libelle: t.commun.voirTout },
];

// Nom lisible d'un marin, à partir du résumé renvoyé par l'API.
const nomMarin = (fil: { marin?: { firstName: string; lastName: string } }): string =>
  fil.marin ? `${fil.marin.firstName} ${fil.marin.lastName}` : "";

export function ConversationsAgentPage() {
  const [liste, setListe] = useState<ConversationResume[] | null>(null);
  const [selection, setSelection] = useState<ConversationDetail | null>(null);
  const [filtre, setFiltre] = useState("OPEN");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [reponse, setReponse] = useState("");

  const chargerListe = useCallback(function () {
    return api
      .get<ConversationResume[]>(`/api/conversations${filtre ? `?statut=${filtre}` : ""}`)
      .then(setListe)
      .catch(function () { setErreur(t.commun.erreurReseau); });
  }, [filtre]);

  useEffect(function () {
    void chargerListe();
  }, [chargerListe]);

  useFluxTempsReel({
    evenements: EVENEMENTS_ECRAN.CONVERSATIONS_AGENT,
    surEvenement: function () {
      void chargerListe();
      if (selection) void rouvrir(selection.id);
    },
  });

  async function rouvrir(conversationId: string) {
    try {
      const fil = await api.get<ConversationDetail>(`/api/conversations/${conversationId}`);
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

  async function repondre() {
    if (!selection) return;
    setErreur("");
    setEnvoi(true);
    try {
      await api.post(`/api/conversations/${selection.id}/messages`, { body: reponse });
      setReponse("");
      await rouvrir(selection.id);
      void chargerListe();
    } catch {
      setErreur(t.commun.erreurReseau);
    } finally {
      setEnvoi(false);
    }
  }

  async function cloturer() {
    if (!selection) return;
    setErreur("");
    setEnvoi(true);
    try {
      await api.post(`/api/conversations/${selection.id}/cloture`, {});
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
        <EnteteAgent titre={selection.subject}
          sousTitre={nomMarin(selection)} icone="notifications" />
        <div className="space-y-4">
          <button type="button" onClick={function () { setSelection(null); }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ardoise hover:text-navy">
            <Icone nom="retour" taille={16} />{t.messages.retour}
          </button>

          {erreur && <Alerte ton="erreur">{erreur}</Alerte>}

          <Card className="space-y-3">
            {selection.messages.map(function (message) {
              const deAgent = message.senderType === "AGENT";
              return (
                <div key={message.id} className={`flex ${deAgent ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-xl px-3 py-2 ${deAgent ? "bg-navy text-white" : "bg-fond text-navy"}`}>
                    <p className="text-[10px] font-semibold opacity-70">
                      {deAgent ? t.messages.dgam : t.messages.marin}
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
              <div className="grid grid-cols-2 gap-2">
                <Button variante="secondaire" chargement={envoi} onClick={cloturer}>
                  {t.messages.cloturer}
                </Button>
                <Button chargement={envoi} disabled={reponse.trim().length === 0} onClick={repondre}>
                  {t.messages.repondre}
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>
    );
  }

  // ---- File des conversations ----
  return (
    <div>
      <EnteteAgent titre={t.messages.titreAgent} sousTitre={t.messages.sousTitreAgent} icone="notifications" />
      <div className="space-y-4">
        <BarreFiltres filtres={FILTRES} actif={filtre} onChange={setFiltre} />
        {erreur && <Alerte ton="erreur">{erreur}</Alerte>}

        {liste.length === 0 ? <EtatVide message={t.messages.aucuneAgent} /> : (
          <div className="space-y-2.5">
            {liste.map(function (fil) {
              return (
                <Card key={fil.id} className="cursor-pointer p-3.5 transition-colors hover:bg-fond"
                  onClick={function () { void ouvrirFil(fil.id); }}>
                  <div className="flex items-start gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy text-[9px] font-bold text-white">
                      {initiales(nomMarin(fil))}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-[13px] font-semibold text-navy">{fil.subject}</p>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <BadgeStatut statut={fil.status} libelle={libelle(t.messages.statut, fil.status)} />
                          {fil.nonLus > 0 && (
                            <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-orange-ci px-1.5 text-[10px] font-bold text-white">
                              {fil.nonLus}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="truncate text-[11px] text-ardoise">
                        {nomMarin(fil)} · {fil.assignedAgentId ? t.messages.assignee : t.messages.partagee}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-ardoise">{fil.dernierMessage}</p>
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