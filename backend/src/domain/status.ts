// ============================================
// domain/status.ts
// Source unique de vérité des statuts métier.
//
// Le schéma Prisma stocke des chaînes pour rester portable et administrable.
// Ce fichier apporte le typage et la validation qui manqueraient sinon :
// tout statut écrit en base passe par ces constantes.
// ============================================

// ---- Marin ----
export const MARIN_STATUS = {
  // Inscrit en ligne, en attente de validation physique au guichet
  PENDING: "PENDING",
  // Créé par l'ARSTM, en attente de validation DGAM du matricule (R20)
  PENDING_DGAM_VALIDATION: "PENDING_DGAM_VALIDATION",
  ACTIVE: "ACTIVE",
  SUSPENDED: "SUSPENDED",
} as const;
export type MarinStatus = (typeof MARIN_STATUS)[keyof typeof MARIN_STATUS];

// Origine de l'inscription, tracée pour l'audit (R19)
export const REGISTRATION_SOURCE = {
  SELF_ONLINE: "SELF_ONLINE",
  DGAM_DESK: "DGAM_DESK",
  ARSTM_ENROLLMENT: "ARSTM_ENROLLMENT",
} as const;
export type RegistrationSource =
  (typeof REGISTRATION_SOURCE)[keyof typeof REGISTRATION_SOURCE];

// ---- Document ----
export const DOCUMENT_STATUS = {
  // Déposé par le marin, pas encore contrôlé
  SCANNED: "SCANNED",
  // Contrôlé par un agent DGAM, QR code généré
  VERIFIED: "VERIFIED",
  // Produit par la plateforme à l'issue d'une demande approuvée
  OFFICIAL_DIGITAL: "OFFICIAL_DIGITAL",
  EXPIRED: "EXPIRED",
  REPLACED: "REPLACED",
  REJECTED: "REJECTED",
  REVOKED: "REVOKED",
  SUSPENDED: "SUSPENDED",
} as const;
export type DocumentStatus =
  (typeof DOCUMENT_STATUS)[keyof typeof DOCUMENT_STATUS];

// Statuts considérés comme définitifs : le document devient immuable (R2)
export const IMMUTABLE_DOCUMENT_STATUSES: DocumentStatus[] = [
  DOCUMENT_STATUS.VERIFIED,
  DOCUMENT_STATUS.OFFICIAL_DIGITAL,
  DOCUMENT_STATUS.REPLACED,
  DOCUMENT_STATUS.REVOKED,
];

// Statuts qui portent un QR code vérifiable publiquement
export const VERIFIABLE_DOCUMENT_STATUSES: DocumentStatus[] = [
  DOCUMENT_STATUS.VERIFIED,
  DOCUMENT_STATUS.OFFICIAL_DIGITAL,
];

// Statuts d'un document en vigueur : il fait foi aujourd'hui, et un seul
// exemplaire par type doit s'y trouver.
//
// La liste coïncide avec VERIFIABLE_DOCUMENT_STATUSES, mais les deux notions
// sont distinctes : l'une dit qu'un QR public répond, l'autre qu'un document
// est opposable. Les confondre ferait qu'une décision sur le QR modifierait
// silencieusement la délivrance.
export const DOCUMENT_IN_FORCE_STATUSES: DocumentStatus[] = [
  DOCUMENT_STATUS.VERIFIED,
  DOCUMENT_STATUS.OFFICIAL_DIGITAL,
];

// ---- Sea Service ----
export const EMBARKATION_STATUS = {
  DECLARED: "DECLARED",
  // Pièces complètes, frais de validation engagés mais pas encore confirmés.
  // Le dossier n'est pas parti à la DGAM et n'entre dans aucune file (R23).
  AWAITING_PAYMENT: "AWAITING_PAYMENT",
  SUBMITTED: "SUBMITTED",
  // Pièces complémentaires demandées par l'agent. Le retour en soumission
  // est gratuit : les frais de validation ne se paient qu'une fois (R23).
  INFO_REQUESTED: "INFO_REQUESTED",
  VERIFIED: "VERIFIED",
  REJECTED: "REJECTED",
} as const;
export type EmbarkationStatus =
  (typeof EMBARKATION_STATUS)[keyof typeof EMBARKATION_STATUS];

// Matrice des transitions autorisées, sur le modèle de REQUEST_TRANSITIONS.
// Toute transition absente est refusée par le service : le cycle de vie ne
// peut pas être court-circuité par un appel direct à l'API.
//
// DECLARED mène à SUBMITTED sans passer par le paiement lorsque la DGAM
// n'a fixé aucun tarif : l'absence de barème vaut exonération.
// REJECTED mène à SUBMITTED, le marin corrige et renvoie lui-même, et à
// INFO_REQUESTED, l'agent rouvre le dossier avec un message. Les deux voies
// de recours de R25 coexistent, et aucune ne donne lieu à un nouveau
// paiement.
export const EMBARKATION_TRANSITIONS: Record<EmbarkationStatus, EmbarkationStatus[]> = {
  DECLARED: ["AWAITING_PAYMENT", "SUBMITTED"],
  AWAITING_PAYMENT: ["SUBMITTED"],
  SUBMITTED: ["VERIFIED", "INFO_REQUESTED", "REJECTED"],
  INFO_REQUESTED: ["SUBMITTED"],
  VERIFIED: [],
  REJECTED: ["SUBMITTED", "INFO_REQUESTED"],
};

// Statuts dont le dossier reste entre les mains du marin : il peut déposer
// une pièce, en retirer une, et soumettre. La liste est explicite plutôt
// que déduite par exclusion, afin qu'un statut ajouté plus tard ne devienne
// pas modifiable sans décision.
export const EMBARKATION_EDITABLE_STATUSES: EmbarkationStatus[] = [
  EMBARKATION_STATUS.DECLARED,
  EMBARKATION_STATUS.AWAITING_PAYMENT,
  EMBARKATION_STATUS.INFO_REQUESTED,
  EMBARKATION_STATUS.REJECTED,
];

// Statuts dont les jours sont comptés comme en attente de vérification.
// AWAITING_PAYMENT en est exclu : la DGAM n'attend rien d'un dossier dont
// les frais ne sont pas réglés, le compteur ne doit pas le présenter comme
// en instance.
export const EMBARKATION_PENDING_STATUSES: EmbarkationStatus[] = [
  EMBARKATION_STATUS.DECLARED,
  EMBARKATION_STATUS.SUBMITTED,
  EMBARKATION_STATUS.INFO_REQUESTED,
];

// ---- Relevé de navigation ----
// Deux états seulement : un relevé est en attente de règlement, ou délivré.
// Il n'expire pas et ne se révoque pas (R24).
export const NAVIGATION_RECORD_STATUS = {
  AWAITING_PAYMENT: "AWAITING_PAYMENT",
  ISSUED: "ISSUED",
} as const;
export type NavigationRecordStatus =
  (typeof NAVIGATION_RECORD_STATUS)[keyof typeof NAVIGATION_RECORD_STATUS];

// ---- Demandes ----
export const REQUEST_STATUS = {
  SUBMITTED: "SUBMITTED",
  AWAITING_PAYMENT: "AWAITING_PAYMENT",
  ASSIGNED: "ASSIGNED",
  IN_REVIEW: "IN_REVIEW",
  INFO_REQUESTED: "INFO_REQUESTED",
  // L'agent instructeur a proposé la validation ; la demande attend
  // l'approbation d'un superviseur (circuit maker-checker DGAMP).
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED: "APPROVED",
  DOCUMENT_AVAILABLE: "DOCUMENT_AVAILABLE",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;
export type RequestStatus =
  (typeof REQUEST_STATUS)[keyof typeof REQUEST_STATUS];

// Matrice des transitions autorisées. Toute transition absente est refusée
// par le service : le workflow ne peut pas être court-circuité par le client.
export const REQUEST_TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  SUBMITTED: ["AWAITING_PAYMENT", "ASSIGNED", "CANCELLED"],
  AWAITING_PAYMENT: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["IN_REVIEW", "INFO_REQUESTED", "REJECTED"],
  // L'instructeur ne délivre plus directement : il propose la validation
  // (PENDING_APPROVAL). Seul un superviseur conclut ensuite (R6, maker-checker).
  IN_REVIEW: ["INFO_REQUESTED", "PENDING_APPROVAL", "REJECTED"],
  INFO_REQUESTED: ["IN_REVIEW", "REJECTED", "CANCELLED"],
  // Issues du superviseur : approuver, renvoyer à l'instructeur, ou rejeter.
  PENDING_APPROVAL: ["APPROVED", "IN_REVIEW", "REJECTED"],
  APPROVED: ["DOCUMENT_AVAILABLE"],
  DOCUMENT_AVAILABLE: [],
  REJECTED: [],
  CANCELLED: [],
};

// Statuts d'une demande encore en cours de traitement : le dossier est entre
// les mains de la DGAM ou du marin, et aucune décision définitive n'est
// prise. La liste est explicite plutôt que déduite par exclusion, afin qu'un
// statut ajouté plus tard ne devienne pas « en cours » sans décision.
//
// DOCUMENT_AVAILABLE en est absent : à ce stade le document existe, c'est lui
// que le moteur de conformité regarde.
export const REQUEST_IN_FLIGHT_STATUSES: RequestStatus[] = [
  REQUEST_STATUS.SUBMITTED,
  REQUEST_STATUS.AWAITING_PAYMENT,
  REQUEST_STATUS.ASSIGNED,
  REQUEST_STATUS.IN_REVIEW,
  REQUEST_STATUS.INFO_REQUESTED,
  REQUEST_STATUS.PENDING_APPROVAL,
  REQUEST_STATUS.APPROVED,
];

export const REQUEST_TYPE = {
  FIRST_ISSUANCE: "FIRST_ISSUANCE",
  RENEWAL: "RENEWAL",
  DUPLICATE: "DUPLICATE",
  UPGRADE: "UPGRADE",
} as const;
export type RequestType = (typeof REQUEST_TYPE)[keyof typeof REQUEST_TYPE];

// Qui a soumis la demande. ARSTM_ENROLLMENT_AGENT ne peut jamais approuver (R21).
export const SUBMITTED_BY_ROLE = {
  MARIN: "MARIN",
  DGAM_AGENT: "DGAM_AGENT",
  ARSTM_ENROLLMENT_AGENT: "ARSTM_ENROLLMENT_AGENT",
} as const;
export type SubmittedByRole =
  (typeof SUBMITTED_BY_ROLE)[keyof typeof SUBMITTED_BY_ROLE];

// ---- Codes a usage unique ----

// Usage d'un code OtpCode. La connexion marin se fait par mot de passe :
// un code n'est plus emis que pour reinitialiser un mot de passe oublie,
// ce qui limite le cout d'envoi aux seuls cas de perte.
export const OTP_PURPOSE = {
  PASSWORD_RESET: "PASSWORD_RESET",
} as const;
export type OtpPurpose = (typeof OTP_PURPOSE)[keyof typeof OTP_PURPOSE];

// ---- Paiement ----
export const PAYMENT_STATUS = {
  PENDING: "PENDING",
  PAID: "PAID",
  FAILED: "FAILED",
  REFUNDED: "REFUNDED",
} as const;
export type PaymentStatus =
  (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS];

// Objet réglé par un paiement. La colonne targetType du modèle Payment a
// été ouverte au lot 5A ; les valeurs vivent ici pour qu'aucun service
// n'écrive la chaîne en clair.
export const PAYMENT_TARGET = {
  REQUEST: "REQUEST",
  EMBARKATION: "EMBARKATION",
  NAVIGATION_RECORD: "NAVIGATION_RECORD",
} as const;
export type PaymentTarget = (typeof PAYMENT_TARGET)[keyof typeof PAYMENT_TARGET];

export const PAYMENT_CHANNEL = {
  MOBILE_MONEY: "MOBILE_MONEY",
  CASH: "CASH",
} as const;
export type PaymentChannel =
  (typeof PAYMENT_CHANNEL)[keyof typeof PAYMENT_CHANNEL];

// Opérateurs Mobile Money disponibles en Côte d'Ivoire
export const MOBILE_MONEY_OPERATORS = [
  "ORANGE_MONEY",
  "MTN_MOMO",
  "WAVE",
  "MOOV_MONEY",
] as const;
export type MobileMoneyOperator = (typeof MOBILE_MONEY_OPERATORS)[number];

// ---- Formation ARSTM ----
export const SESSION_STATUS = {
  // Inscriptions ouvertes, quorum non atteint (R15)
  WAITING_FOR_QUORUM: "WAITING_FOR_QUORUM",
  // Quorum atteint, dates et formateur fixés
  SCHEDULED: "SCHEDULED",
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
} as const;
export type SessionStatus =
  (typeof SESSION_STATUS)[keyof typeof SESSION_STATUS];

export const ENROLLMENT_STATUS = {
  // Proposée automatiquement par le scan d'expiration (module B)
  PROPOSED: "PROPOSED",
  // Le marin a accepté, en attente de quorum
  PENDING: "PENDING",
  CONFIRMED: "CONFIRMED",
  COMPLETED: "COMPLETED",
  DECLINED: "DECLINED",
  CANCELLED: "CANCELLED",
} as const;
export type EnrollmentStatus =
  (typeof ENROLLMENT_STATUS)[keyof typeof ENROLLMENT_STATUS];

export const ENROLLMENT_SOURCE = {
  MARIN: "MARIN",
  ARSTM: "ARSTM",
  SYSTEM_EXPIRY_SCAN: "SYSTEM_EXPIRY_SCAN",
} as const;
export type EnrollmentSource =
  (typeof ENROLLMENT_SOURCE)[keyof typeof ENROLLMENT_SOURCE];

// ---- Notifications ----
export const NOTIFICATION_CHANNEL = {
  SMS: "SMS",
  WHATSAPP: "WHATSAPP",
  EMAIL: "EMAIL",
} as const;
export type NotificationChannel =
  (typeof NOTIFICATION_CHANNEL)[keyof typeof NOTIFICATION_CHANNEL];

// ---- Catégories de certificats ----
export const CERTIFICATE_CATEGORY = {
  STCW: "STCW",
  MEDICAL: "MEDICAL",
  SEAMAN_BOOK: "SEAMAN_BOOK",
  OTHER: "OTHER",
} as const;
export type CertificateCategory =
  (typeof CERTIFICATE_CATEGORY)[keyof typeof CERTIFICATE_CATEGORY];