import ActivitiesPage from "./components/activities/ActivitiesPage";
import ConceptsPage from "./components/concepts/ConceptsPage";
import CalendarPage from "./components/calendar/CalendarPage";
import ToolsPage from "./components/tools/ToolsPage";
import ToolsHomePage from "./components/tools/ToolsHomePage";
import SettingsPage from "./components/settings/SettingsPage";
import TagManagerPage from "./components/tags/TagManagerPage";
import TimeThemesListPage from "./components/timeThemes/TimeThemesListPage";
import TimeThemeForm from "./components/timeThemes/TimeThemeForm";
import TodayPage from "./components/today/TodayPage";
import FocusPage from "./components/focus/FocusPage";
import SessionPage from "./components/session/SessionPage";
import ActionsListPage from "./components/actions/ActionsListPage";
import ActionForm from "./components/actions/ActionForm";
import ProjectsListPage from "./components/projects/ProjectsListPage";
import ProjectForm from "./components/projects/ProjectForm";
import GoalsListPage from "./components/goals/GoalsListPage";
import GoalForm from "./components/goals/GoalForm";
import ManageGoalPage from "./components/goals/ManageGoal";
import MilestoneForm from "./components/milestones/MilestoneForm";
import IntervalsListPage from "./components/intervals/IntervalsListPage";
import IntervalForm from "./components/intervals/IntervalForm";
import JournalsListPage from "./components/journals/JournalsListPage";
import JournalDetailPage from "./components/journals/JournalDetailPage";
import TrainingLabHubPage from "./components/skills/TrainingLabHubPage";
import EvidenceLabPage from "./components/skills/EvidenceLabPage";
import EvidenceDrillPage from "./components/skills/EvidenceDrillPage";
import ClarityLabPage from "./components/skills/ClarityLabPage";
import ClaritySessionPage from "./components/skills/ClaritySessionPage";
import DecompositionLabPage from "./components/skills/DecompositionLabPage";
import DecompositionSessionPage from "./components/skills/DecompositionSessionPage";
import DecompositionRealWorkPage from "./components/skills/DecompositionRealWorkPage";
import VerificationLabPage from "./components/skills/VerificationLabPage";
import VerificationSessionPage from "./components/skills/VerificationSessionPage";
import VerificationRealWorkPage from "./components/skills/VerificationRealWorkPage";
import DelegationLabPage from "./components/skills/DelegationLabPage";
import DelegationSessionPage from "./components/skills/DelegationSessionPage";
import DelegationRealWorkPage from "./components/skills/DelegationRealWorkPage";
import MonitoringLabPage from "./components/skills/MonitoringLabPage";
import MonitoringSessionPage from "./components/skills/MonitoringSessionPage";
import MonitoringSelfAuditPage from "./components/skills/MonitoringSelfAuditPage";
import FeelingsNeedsPage from "./components/learn/FeelingsNeedsPage";
import FeelingsNeedsLoopPage from "./components/learn/FeelingsNeedsLoopPage";
import FeelingsNeedsHistoryPage from "./components/learn/FeelingsNeedsHistoryPage";
import FeelingsNeedsFramePage from "./components/learn/FeelingsNeedsFramePage";
import NoticingPage from "./components/impact/NoticingPage";
import NoticingFramePage from "./components/impact/NoticingFramePage";
import NoticingLoopPage from "./components/impact/NoticingLoopPage";
import NoticingLogPage from "./components/impact/NoticingLogPage";
import ReflectHomePage from "./components/reflect/ReflectHomePage";
import ReflectEntryPage from "./components/reflect/ReflectEntryPage";
import ReflectPastListPage from "./components/reflect/ReflectPastListPage";
import ReflectPastEntryPage from "./components/reflect/ReflectPastEntryPage";
import { Navigate } from "react-router";

export default [
  {
    index: true,
    element: <Navigate to="/today" replace />,
  },
  {
    path: "/concepts",
    element: <ConceptsPage />,
  },
  {
    path: "/activities",
    element: <ActivitiesPage />,
  },
  {
    path: "/tools",
    element: <ToolsHomePage />,
  },
  {
    path: "/tools/time-map",
    element: <ToolsPage />,
  },
  {
    path: "/tools/journals",
    element: <JournalsListPage />,
  },
  {
    // The AI Training Lab hub. A new parent, not a gate — every lab route
    // below keeps working and keeps its bookmarks.
    path: "/tools/skills",
    element: <TrainingLabHubPage />,
  },
  {
    path: "/tools/skills/evidence",
    element: <EvidenceLabPage />,
  },
  {
    path: "/tools/skills/evidence/drill",
    element: <EvidenceDrillPage />,
  },
  {
    path: "/tools/skills/clarity",
    element: <ClarityLabPage />,
  },
  {
    path: "/tools/skills/clarity/session",
    element: <ClaritySessionPage />,
  },
  {
    path: "/tools/skills/decomposition",
    element: <DecompositionLabPage />,
  },
  {
    path: "/tools/skills/decomposition/session",
    element: <DecompositionSessionPage />,
  },
  {
    path: "/tools/skills/decomposition/real-work",
    element: <DecompositionRealWorkPage />,
  },
  {
    path: "/tools/skills/verification",
    element: <VerificationLabPage />,
  },
  {
    path: "/tools/skills/verification/session",
    element: <VerificationSessionPage />,
  },
  {
    path: "/tools/skills/verification/real-work",
    element: <VerificationRealWorkPage />,
  },
  {
    path: "/tools/skills/delegation",
    element: <DelegationLabPage />,
  },
  {
    path: "/tools/skills/delegation/session",
    element: <DelegationSessionPage />,
  },
  {
    path: "/tools/skills/delegation/real-work",
    element: <DelegationRealWorkPage />,
  },
  {
    path: "/tools/skills/monitoring",
    element: <MonitoringLabPage />,
  },
  {
    path: "/tools/skills/monitoring/session",
    element: <MonitoringSessionPage />,
  },
  {
    path: "/tools/skills/monitoring/self-audit",
    element: <MonitoringSelfAuditPage />,
  },
  {
    // Learn · Feelings & Needs (Module 1). Namespaced under /tools/learn per the
    // demo plan, mirroring how the skill tools sit under /tools/skills.
    path: "/tools/learn/feelings-needs",
    element: <FeelingsNeedsPage />,
  },
  {
    path: "/tools/learn/feelings-needs/frame",
    element: <FeelingsNeedsFramePage />,
  },
  {
    path: "/tools/learn/feelings-needs/loop",
    element: <FeelingsNeedsLoopPage />,
  },
  {
    path: "/tools/learn/feelings-needs/history",
    element: <FeelingsNeedsHistoryPage />,
  },
  {
    // Impact · Noticing (Act 1). A new second-level namespace, staged inside
    // Tracker exactly as Feelings & Needs is (build plan §2) — migrates to
    // Impact's standalone app later.
    path: "/tools/impact/noticing",
    element: <NoticingPage />,
  },
  {
    path: "/tools/impact/noticing/frame",
    element: <NoticingFramePage />,
  },
  {
    path: "/tools/impact/noticing/loop",
    element: <NoticingLoopPage />,
  },
  {
    path: "/tools/impact/noticing/log",
    element: <NoticingLogPage />,
  },
  {
    // Reflect (B4). Live but unlinked until B7 puts the card on the Tools home (PD-5).
    // The entry route is the open entry, the calm close and, from B5, the after-entry
    // question and the done line.
    path: "/tools/reflect",
    element: <ReflectHomePage />,
  },
  {
    path: "/tools/reflect/entry",
    element: <ReflectEntryPage />,
  },
  {
    // Past entries (B6): the list, and one entry read back. Unlinked from Tools until B7 (PD-5).
    path: "/tools/reflect/past",
    element: <ReflectPastListPage />,
  },
  {
    path: "/tools/reflect/past/:id",
    element: <ReflectPastEntryPage />,
  },
  {
    path: "/tools/journals/:id",
    element: <JournalDetailPage />,
  },
  {
    path: "/settings",
    element: <SettingsPage />,
  },
  {
    path: "/settings/tags",
    element: <TagManagerPage />,
  },
  {
    path: "/activities/timeThemes",
    element: <TimeThemesListPage />,
  },
  {
    path: "/activities/timeTheme/:id?",
    element: <TimeThemeForm />,
  },
  {
    path: "/calendar",
    element: <CalendarPage />,
  },
  {
    path: "/today",
    element: <TodayPage />,
  },
  {
    path: "/focus",
    element: <FocusPage />,
  },
  {
    // The session (SR6): its own page, without the app's navigation (root.tsx).
    path: "/session",
    element: <SessionPage />,
  },
  {
    path: "/activities/actions",
    element: <ActionsListPage />,
  },
  {
    path: "/activities/action/:id?",
    element: <ActionForm />,
  },
  {
    path: "/activities/projects",
    element: <ProjectsListPage />,
  },
  {
    path: "/activities/project/:id?",
    element: <ProjectForm />,
  },
  {
    path: "/activities/intervals",
    element: <IntervalsListPage />,
  },
  {
    path: "/activities/interval/:id?",
    element: <IntervalForm mode="interval" />,
  },
  {
    path: "/activities/routine/:id?",
    element: <IntervalForm mode="routine" />,
  },
  {
    path: "/activities/goals",
    element: <GoalsListPage />,
  },
  {
    path: "/activities/goal",
    element: <GoalForm />,
  },
  {
    path: "/activities/goal/:id",
    element: <ManageGoalPage />,
  },
  {
    path: "/activities/goal/:goalId/milestone/:milestoneId?",
    element: <MilestoneForm />,
  },
]
