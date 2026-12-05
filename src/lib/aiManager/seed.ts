import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiAgentPermissions,
  aiAgents,
  aiMemory,
  aiSchedules,
  aiSystemSettings,
} from '../../db/schema.ts';

interface AgentSeedDef {
  code: 'admin' | 'client' | 'academy' | 'business' | 'guardian';
  name: string;
  roleTitle: string;
  description: string;
  missionStatement: string;
  responsibilities: string[];
  avatarIcon: string;
  accentColor: string;
  autonomyLevel: 1 | 2 | 3;
  maxDailyMissions: number;
  maxDailyTokens: number;
  permissions: Array<{
    permissionKey: string;
    label: string;
    description: string;
    category: 'read' | 'draft' | 'write' | 'notify' | 'report' | 'sensitive';
    isAllowed: boolean;
    requiresApproval: boolean;
    minAutonomyLevel: number;
    isHardLocked?: boolean;
  }>;
}

const AGENT_SEEDS: AgentSeedDef[] = [
  {
    code: 'admin',
    name: 'LUDO AI ADMIN',
    roleTitle: 'Assistant administratif et gestionnaire opérationnel',
    description:
      'Supervise l’activité globale de LUDO_CONSULTING, consolide les rapports quotidiens/hebdomadaires/mensuels, repère les dossiers incomplets et priorise les actions nécessitant l’administrateur.',
    missionStatement:
      'Garantir une vision claire, fiable et à jour de l’activité administrative et financière en FCFA sans jamais prendre de décision financière autonome.',
    responsibilities: [
      'Surveiller les nouvelles inscriptions et commandes',
      'Organiser les demandes reçues et identifier les dossiers incomplets',
      'Produire les rapports quotidiens (7 rubriques officielles), hebdomadaires et mensuels',
      'Signaler les paiements en attente ou justificatifs à vérifier',
      'Préparer les synthèses exécutives et prioriser les actions humaines',
    ],
    avatarIcon: 'shield-bot',
    accentColor: '#2563EB',
    autonomyLevel: 2,
    maxDailyMissions: 50,
    maxDailyTokens: 200000,
    permissions: [
      {
        permissionKey: 'read_platform_snapshot',
        label: 'Lire le tableau de bord & KPI',
        description: 'Accès en lecture aux indicateurs agrégés réels (CA, commandes, inscriptions, frais).',
        category: 'read',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'generate_reports',
        label: 'Générer les rapports officiels',
        description: 'Produire les rapports quotidiens, hebdomadaires et mensuels structurés.',
        category: 'report',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'read_incomplete_enrollments',
        label: 'Contrôler les inscriptions incomplètes',
        description: 'Identifier les dossiers en attente de paiement ou de justificatif.',
        category: 'read',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'propose_message_status',
        label: 'Classer les messages de contact',
        description: 'Proposer le passage d’un message en lu/archivé (validation requise).',
        category: 'write',
        isAllowed: true,
        requiresApproval: true,
        minAutonomyLevel: 2,
      },
      {
        permissionKey: 'notify_admin',
        label: 'Envoyer des alertes administrateur',
        description: 'Créer des notifications dédupliquées dans le centre IA.',
        category: 'notify',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'financial_payment_validation',
        label: 'Valider / rembourser un paiement',
        description: 'BLOQUÉ PAR SÉCURITÉ : toute décision financière reste strictement humaine.',
        category: 'sensitive',
        isAllowed: false,
        requiresApproval: true,
        minAutonomyLevel: 99,
        isHardLocked: true,
      },
      {
        permissionKey: 'delete_business_records',
        label: 'Supprimer définitivement des données',
        description: 'BLOQUÉ PAR SÉCURITÉ : aucune suppression irréversible autorisée par IA.',
        category: 'sensitive',
        isAllowed: false,
        requiresApproval: true,
        minAutonomyLevel: 99,
        isHardLocked: true,
      },
    ],
  },
  {
    code: 'client',
    name: 'LUDO AI CLIENT',
    roleTitle: 'Responsable intelligent de la relation client',
    description:
      'Accueille les visiteurs 24/7 même en l’absence de l’administrateur, répond aux FAQ avec les données officielles, oriente vers Academy/Tech/Shop et qualifie les prospects.',
    missionStatement:
      'Offrir un accueil professionnel et fidèle aux tarifs officiels publiés, sans jamais inventer un prix, un délai ou un opérateur Mobile Money non vérifié.',
    responsibilities: [
      'Accueillir les visiteurs et répondre aux questions fréquentes',
      'Présenter les services LUDO TECH, formations LUDO ACADEMY et produits LUDO SHOP',
      'Expliquer les modalités d’inscription et de paiement manuel vérifié',
      'Recueillir les besoins et enregistrer les demandes de devis qualifiées',
      'Préparer les brouillons de réponses aux messages complexes pour l’administrateur',
    ],
    avatarIcon: 'message-circle',
    accentColor: '#0EA5E9',
    autonomyLevel: 2,
    maxDailyMissions: 60,
    maxDailyTokens: 160000,
    permissions: [
      {
        permissionKey: 'read_public_catalog',
        label: 'Lire le catalogue public officiel',
        description: 'Formations publiées, services, produits, coordonnées et FAQ officielles.',
        category: 'read',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'public_chat_response',
        label: 'Répondre aux visiteurs en direct',
        description: 'Conversation publique encadrée par les données officielles.',
        category: 'write',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'register_quote_request',
        label: 'Enregistrer une demande de devis',
        description: 'Créer une demande de devis client dans service_requests (niveau ≥ 2).',
        category: 'write',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 2,
      },
      {
        permissionKey: 'draft_contact_reply',
        label: 'Préparer une réponse client (brouillon)',
        description: 'Rédiger un brouillon soumis au centre de validation avant envoi.',
        category: 'draft',
        isAllowed: true,
        requiresApproval: true,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'modify_official_prices',
        label: 'Accorder des remises / modifier les prix',
        description: 'BLOQUÉ PAR SÉCURITÉ : les tarifs officiels ne peuvent être altérés par IA.',
        category: 'sensitive',
        isAllowed: false,
        requiresApproval: true,
        minAutonomyLevel: 99,
        isHardLocked: true,
      },
    ],
  },
  {
    code: 'academy',
    name: 'LUDO AI ACADEMY',
    roleTitle: 'Assistant pédagogique intelligent',
    description:
      'Accompagne les apprenants inscrits dans LUDO ACADEMY : explications de cours, exercices guidés, quiz formatifs, aide au débogage Python/JavaScript et analyse des difficultés récurrentes.',
    missionStatement:
      'S’appuyer prioritairement sur les contenus validés de LUDO ACADEMY, adapter le niveau d’explication à l’apprenant et ne jamais inventer ni modifier de notes officielles.',
    responsibilities: [
      'Accompagner les apprenants et expliquer les modules officiels',
      'Générer des exercices progressifs et quiz d’entraînement',
      'Expliquer les erreurs de programmation (Python, JavaScript, web, IA)',
      'Proposer des ressources pédagogiques complémentaires pertinentes',
      'Fournir à l’administrateur un bilan des difficultés récurrentes et de la progression',
    ],
    avatarIcon: 'graduation-cap',
    accentColor: '#10B981',
    autonomyLevel: 2,
    maxDailyMissions: 50,
    maxDailyTokens: 180000,
    permissions: [
      {
        permissionKey: 'read_course_curriculum',
        label: 'Lire les programmes & leçons validés',
        description: 'Accès aux modules et leçons publiés de LUDO ACADEMY.',
        category: 'read',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'learner_tutoring',
        label: 'Tutorat individuel des apprenants',
        description: 'Dialogue isolé par utilisateur sur ses propres formations inscrites.',
        category: 'write',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'generate_exercises_quiz',
        label: 'Générer exercices et quiz formatifs',
        description: 'Créer des exercices non notés officiellement pour l’entraînement.',
        category: 'draft',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'modify_official_grades',
        label: 'Modifier les notes / progressions officielles',
        description: 'BLOQUÉ PAR SÉCURITÉ : l’agent ne modifie jamais les évaluations officielles.',
        category: 'sensitive',
        isAllowed: false,
        requiresApproval: true,
        minAutonomyLevel: 99,
        isHardLocked: true,
      },
    ],
  },
  {
    code: 'business',
    name: 'LUDO AI BUSINESS',
    roleTitle: 'Assistant commercial et professionnel',
    description:
      'Intervient sur LUDO TECH et LUDO SHOP : analyse des prospects, brouillons de devis, cahiers des charges, propositions commerciales, descriptions de prestations et relances structurées.',
    missionStatement:
      'Préparer des livrables commerciaux rigoureux à valider avant transmission officielle, sans jamais promettre un délai ou un engagement non confirmé.',
    responsibilities: [
      'Analyser les demandes de devis et qualifier les besoins techniques',
      'Générer des brouillons de devis et propositions commerciales (validation humaine requise)',
      'Rédiger des cahiers des charges et descriptions de prestations',
      'Préparer des relances commerciales professionnelles',
      'Conseiller sur le positionnement des produits numériques LUDO SHOP',
    ],
    avatarIcon: 'briefcase',
    accentColor: '#C5A059',
    autonomyLevel: 1,
    maxDailyMissions: 40,
    maxDailyTokens: 160000,
    permissions: [
      {
        permissionKey: 'read_service_requests',
        label: 'Lire les demandes de devis LUDO TECH',
        description: 'Accès aux demandes prospects et statuts commerciaux.',
        category: 'read',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'draft_commercial_proposal',
        label: 'Rédiger brouillons de devis & cahiers des charges',
        description: 'Toujours marqués « Proposition à valider » dans le centre de validation.',
        category: 'draft',
        isAllowed: true,
        requiresApproval: true,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'propose_quote_status',
        label: 'Proposer un changement de statut devis',
        description: 'Passer une demande en « À l’étude » ou « Devis envoyé » après validation.',
        category: 'write',
        isAllowed: true,
        requiresApproval: true,
        minAutonomyLevel: 2,
      },
      {
        permissionKey: 'send_binding_contract',
        label: 'Valider un engagement contractuel sans accord',
        description: 'BLOQUÉ PAR SÉCURITÉ : aucun engagement commercial définitif sans validation.',
        category: 'sensitive',
        isAllowed: false,
        requiresApproval: true,
        minAutonomyLevel: 99,
        isHardLocked: true,
      },
    ],
  },
  {
    code: 'guardian',
    name: 'LUDO AI GUARDIAN',
    roleTitle: 'Surveillance intelligente et prévention des anomalies',
    description:
      'Analyse en continu les signaux opérationnels et techniques : paiements en attente anormalement longue, commandes bloquées, inscriptions incomplètes, alertes anti-fraude et erreurs API.',
    missionStatement:
      'Détecter rapidement les anomalies, les classer selon 4 niveaux (Information, Attention, Important, Critique) et alerter l’administrateur sans spam ni action destructive.',
    responsibilities: [
      'Repérer les paiements en attente ou en vérification prolongée (> 24 h / > 48 h)',
      'Détecter les commandes bloquées et inscriptions incomplètes',
      'Surveiller les alertes anti-fraude ouvertes et doublons de références',
      'Contrôler les erreurs API IA répétitives et la consommation de quotas',
      'Produire des alertes contextualisées classées en 4 niveaux de gravité',
    ],
    avatarIcon: 'radar',
    accentColor: '#EF4444',
    autonomyLevel: 3,
    maxDailyMissions: 60,
    maxDailyTokens: 120000,
    permissions: [
      {
        permissionKey: 'run_anomaly_scan',
        label: 'Exécuter les scans d’anomalies',
        description: 'Contrôle déterministe et IA sur paiements, commandes, inscriptions et erreurs.',
        category: 'read',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'emit_classified_alerts',
        label: 'Émettre des alertes classées (4 niveaux)',
        description: 'Information, Attention, Important, Critique (avec déduplication).',
        category: 'notify',
        isAllowed: true,
        requiresApproval: false,
        minAutonomyLevel: 1,
      },
      {
        permissionKey: 'modify_security_roles',
        label: 'Modifier les rôles / bloquer un admin',
        description: 'BLOQUÉ PAR SÉCURITÉ : aucune élévation ou modification de privilèges par IA.',
        category: 'sensitive',
        isAllowed: false,
        requiresApproval: true,
        minAutonomyLevel: 99,
        isHardLocked: true,
      },
    ],
  },
];

export function computeNextRunAt(
  cronFrequency: string | null,
  runHourUtc: number | null,
  runDayOfWeek: number | null,
  runDayOfMonth: number | null,
  fromDate = new Date()
): Date {
  const next = new Date(fromDate.getTime());
  const hour = Math.max(0, Math.min(23, runHourUtc ?? 7));

  if (cronFrequency === 'hourly') {
    next.setUTCMinutes(0, 0, 0);
    next.setUTCHours(next.getUTCHours() + 1);
    return next;
  }

  if (cronFrequency === 'weekly') {
    const targetDay = Math.max(0, Math.min(6, runDayOfWeek ?? 1));
    next.setUTCHours(hour, 0, 0, 0);
    let diff = (targetDay - next.getUTCDay() + 7) % 7;
    if (diff === 0 && next.getTime() <= fromDate.getTime()) diff = 7;
    next.setUTCDate(next.getUTCDate() + diff);
    return next;
  }

  if (cronFrequency === 'monthly') {
    const targetDom = Math.max(1, Math.min(28, runDayOfMonth ?? 1));
    next.setUTCHours(hour, 0, 0, 0);
    next.setUTCDate(targetDom);
    if (next.getTime() <= fromDate.getTime()) {
      next.setUTCMonth(next.getUTCMonth() + 1);
      next.setUTCDate(targetDom);
    }
    return next;
  }

  // daily default
  next.setUTCHours(hour, 0, 0, 0);
  if (next.getTime() <= fromDate.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next;
}

let seededOnce = false;

export async function ensureAiManagerSeeded(): Promise<void> {
  if (seededOnce) return;

  // 1. Singleton system settings
  await db
    .insert(aiSystemSettings)
    .values({ key: 'main' })
    .onConflictDoNothing();

  // 2. Five official agents + permissions
  const agentIdByCode = new Map<string, number>();

  for (const def of AGENT_SEEDS) {
    const [existing] = await db
      .select()
      .from(aiAgents)
      .where(eq(aiAgents.code, def.code))
      .limit(1);

    let agentId: number;
    if (existing) {
      agentId = existing.id;
    } else {
      const [inserted] = await db
        .insert(aiAgents)
        .values({
          code: def.code,
          name: def.name,
          roleTitle: def.roleTitle,
          description: def.description,
          missionStatement: def.missionStatement,
          responsibilities: def.responsibilities,
          avatarIcon: def.avatarIcon,
          accentColor: def.accentColor,
          status: 'active',
          autonomyLevel: def.autonomyLevel,
          provider: 'gemini',
          model: 'gemini-4-hydrogen',
          thinkingLevel: 'LOW',
          maxDailyMissions: def.maxDailyMissions,
          maxDailyTokens: def.maxDailyTokens,
          maxStepsPerMission: 4,
        })
        .onConflictDoNothing()
        .returning();

      if (inserted) {
        agentId = inserted.id;
      } else {
        const [refetched] = await db
          .select()
          .from(aiAgents)
          .where(eq(aiAgents.code, def.code))
          .limit(1);
        agentId = refetched.id;
      }
    }

    agentIdByCode.set(def.code, agentId);

    for (const perm of def.permissions) {
      const [existingPerm] = await db
        .select({ id: aiAgentPermissions.id })
        .from(aiAgentPermissions)
        .where(
          and(
            eq(aiAgentPermissions.agentId, agentId),
            eq(aiAgentPermissions.permissionKey, perm.permissionKey)
          )
        )
        .limit(1);

      if (!existingPerm) {
        await db.insert(aiAgentPermissions).values({
          agentId,
          permissionKey: perm.permissionKey,
          label: perm.label,
          description: perm.description,
          category: perm.category,
          isAllowed: perm.isHardLocked ? false : perm.isAllowed,
          requiresApproval: perm.isHardLocked ? true : perm.requiresApproval,
          minAutonomyLevel: perm.minAutonomyLevel,
          isHardLocked: Boolean(perm.isHardLocked),
        });
      }
    }
  }

  // 3. Default scheduled reports & event-driven automations
  const scheduleDefs: Array<{
    code: string;
    agentCode: string;
    name: string;
    description: string;
    scheduleType: 'cron' | 'event';
    cronFrequency?: 'hourly' | 'daily' | 'weekly' | 'monthly';
    runHourUtc?: number;
    runDayOfWeek?: number;
    runDayOfMonth?: number;
    eventTrigger?: string;
    missionPromptTemplate: string;
    priority: string;
    isEnabled: boolean;
  }> = [
    {
      code: 'CRON_DAILY_REPORT',
      agentCode: 'admin',
      name: 'Rapport quotidien officiel',
      description:
        'Produit chaque matin (07h00 UTC / 08h00 Libreville) le rapport à 7 rubriques basé sur les données réelles.',
      scheduleType: 'cron',
      cronFrequency: 'daily',
      runHourUtc: 7,
      missionPromptTemplate:
        'Prépare le rapport quotidien officiel en 7 points : 1) Nouvelles inscriptions, 2) Nouvelles commandes, 3) Paiements enregistrés, 4) Demandes clients, 5) Problèmes rencontrés, 6) Tâches en attente, 7) Actions nécessitant une intervention humaine.',
      priority: 'normal',
      isEnabled: true,
    },
    {
      code: 'CRON_WEEKLY_REPORT',
      agentCode: 'admin',
      name: 'Synthèse hebdomadaire exécutive',
      description: 'Bilan hebdomadaire chaque lundi matin (chiffre d’affaires, formations, shop, devis, agents).',
      scheduleType: 'cron',
      cronFrequency: 'weekly',
      runHourUtc: 7,
      runDayOfWeek: 1,
      missionPromptTemplate:
        'Prépare le rapport hebdomadaire complet : activité commerciale en FCFA, inscriptions LUDO ACADEMY, commandes LUDO SHOP, paiements et frais de service, demandes de devis LUDO TECH, anomalies et actions exécutées par les agents.',
      priority: 'normal',
      isEnabled: true,
    },
    {
      code: 'CRON_MONTHLY_REPORT',
      agentCode: 'admin',
      name: 'Rapport mensuel consolidé',
      description: 'Bilan mensuel le 1er de chaque mois sur l’ensemble des pôles et coûts IA.',
      scheduleType: 'cron',
      cronFrequency: 'monthly',
      runHourUtc: 8,
      runDayOfMonth: 1,
      missionPromptTemplate:
        'Prépare le rapport mensuel consolidé de LUDO_CONSULTING : performance par pôle, revenus confirmés et frais (5%–10%), apprenants actifs, demandes clients, anomalies traitées et décisions en attente.',
      priority: 'high',
      isEnabled: true,
    },
    {
      code: 'CRON_GUARDIAN_WATCH',
      agentCode: 'guardian',
      name: 'Veille anomalies LUDO GUARDIAN',
      description: 'Scan horaire déterministe des paiements bloqués, commandes en attente et alertes anti-fraude.',
      scheduleType: 'cron',
      cronFrequency: 'hourly',
      missionPromptTemplate:
        'Exécute un scan complet des anomalies opérationnelles et classe chaque point selon Information, Attention, Important ou Critique.',
      priority: 'normal',
      isEnabled: true,
    },
    {
      code: 'EVT_NEW_SERVICE_REQUEST',
      agentCode: 'business',
      name: 'Analyse automatique des nouveaux devis',
      description: 'Qualifie toute nouvelle demande LUDO TECH et prépare une proposition à valider.',
      scheduleType: 'event',
      eventTrigger: 'new_service_request',
      missionPromptTemplate:
        'Analyse la nouvelle demande de devis reçue, identifie les besoins techniques, et prépare un brouillon structuré de proposition commerciale à valider par l’administrateur.',
      priority: 'high',
      isEnabled: true,
    },
    {
      code: 'EVT_NEW_CONTACT_MESSAGE',
      agentCode: 'client',
      name: 'Préparation de réponse aux messages clients',
      description: 'Analyse chaque nouveau message de contact et propose un brouillon de réponse validable.',
      scheduleType: 'event',
      eventTrigger: 'new_contact_message',
      missionPromptTemplate:
        'Analyse le nouveau message client, évalue son urgence et rédige un brouillon de réponse fidèle aux informations officielles de LUDO_CONSULTING pour validation humaine.',
      priority: 'normal',
      isEnabled: true,
    },
    {
      code: 'EVT_NEW_ENROLLMENT',
      agentCode: 'admin',
      name: 'Suivi automatique nouvelle inscription',
      description: 'Vérifie la complétude du dossier d’inscription LUDO ACADEMY et alerte si nécessaire.',
      scheduleType: 'event',
      eventTrigger: 'new_enrollment',
      missionPromptTemplate:
        'Enregistre le suivi de la nouvelle inscription LUDO ACADEMY, vérifie l’état du paiement associé et indique les prochaines étapes de vérification.',
      priority: 'normal',
      isEnabled: false,
    },
    {
      code: 'EVT_NEW_ORDER',
      agentCode: 'admin',
      name: 'Suivi automatique nouvelle commande',
      description: 'Analyse toute nouvelle commande LUDO SHOP (base, frais de service, paiement attendu).',
      scheduleType: 'event',
      eventTrigger: 'new_order',
      missionPromptTemplate:
        'Analyse la nouvelle commande LUDO SHOP, résume les produits commandés, le montant TTC en FCFA et le statut de paiement.',
      priority: 'normal',
      isEnabled: false,
    },
    {
      code: 'EVT_NEW_PAYMENT_PROOF',
      agentCode: 'guardian',
      name: 'Pré-contrôle justificatif de paiement',
      description:
        'Signale à l’administrateur tout nouveau justificatif transmis (sans jamais valider le paiement automatiquement).',
      scheduleType: 'event',
      eventTrigger: 'new_payment_proof',
      missionPromptTemplate:
        'Pré-contrôle la transmission du justificatif de paiement, rappelle les vérifications obligatoires sur le compte réel et émet une notification prioritaire pour l’administrateur.',
      priority: 'high',
      isEnabled: true,
    },
  ];

  for (const s of scheduleDefs) {
    const agentId = agentIdByCode.get(s.agentCode);
    if (!agentId) continue;
    await db
      .insert(aiSchedules)
      .values({
        code: s.code,
        agentId,
        name: s.name,
        description: s.description,
        scheduleType: s.scheduleType,
        cronFrequency: s.cronFrequency ?? null,
        runHourUtc: s.runHourUtc ?? null,
        runDayOfWeek: s.runDayOfWeek ?? null,
        runDayOfMonth: s.runDayOfMonth ?? null,
        eventTrigger: s.eventTrigger ?? '',
        missionPromptTemplate: s.missionPromptTemplate,
        priority: s.priority,
        isEnabled: s.isEnabled,
        nextRunAt:
          s.scheduleType === 'cron'
            ? computeNextRunAt(
                s.cronFrequency ?? 'daily',
                s.runHourUtc ?? 7,
                s.runDayOfWeek ?? 1,
                s.runDayOfMonth ?? 1
              )
            : null,
      })
      .onConflictDoNothing();
  }

  // 4. Initial official verified operational memory (only if ai_memory is empty)
  const existingMem = await db.select({ id: aiMemory.id }).from(aiMemory).limit(1);
  if (existingMem.length === 0) {
    const now = new Date();
    await db.insert(aiMemory).values([
      {
        agentId: null,
        category: 'official_info',
        trustLevel: 'official',
        title: 'Identité & coordonnées officielles LUDO_CONSULTING',
        content:
          'Nom commercial : LUDO_CONSULTING - TECHOVA (Ludo_Consulting-Academy). Slogan : « Innover - Développer - Réussir ». Marchés : Gabon, Afrique francophone et diaspora francophone. Devise principale : FCFA (XAF). Téléphone & WhatsApp officiel : +241 06 65 42 35 (24106654235). E-mail officiel : ludo.consulting3@gmail.com. Trois pôles : LUDO ACADEMY (formations), LUDO TECH (développement web/mobile, IA, solutions digitales), LUDO SHOP (produits numériques).',
        tags: ['identite', 'contact', 'officiel'],
        isActive: true,
        validatedAt: now,
      },
      {
        agentId: null,
        category: 'internal_procedure',
        trustLevel: 'official',
        title: 'Règle stricte Mobile Money & validation des paiements',
        content:
          'Les numéros Mobile Money provisoires (077022306 et 062641120) sont des comptes personnels provisoires dont l’opérateur est « Opérateur à vérifier » tant que l’administrateur ne l’a pas confirmé manuellement. NE JAMAIS attribuer Airtel Money ou Moov Money à ces numéros sans vérification confirmée en base. Une capture d’écran ne vaut jamais preuve de paiement : seule la vérification humaine sur le relevé réel confirme une transaction.',
        tags: ['paiement', 'conformite', 'mobile-money'],
        isActive: true,
        validatedAt: now,
      },
      {
        agentId: null,
        category: 'validated_instruction',
        trustLevel: 'validated',
        title: 'Politique de frais de service & tarifs',
        content:
          'Les frais de service sont strictement encadrés côté serveur entre 5 % et 10 % et ne doivent jamais être inventés ou modifiés par un agent IA. Les devis générés par LUDO AI BUSINESS sont toujours des brouillons « Proposition à valider » jusqu’à approbation humaine.',
        tags: ['frais', 'tarifs', 'devis'],
        isActive: true,
        validatedAt: now,
      },
    ]);
  }

  seededOnce = true;
}
