export const GET_PROJECTS = `
  query GetProjects {
    projects {
      id
      title
      dod
      type
      priority
      startDate
      endDate
      actions {
        id
        title
        done
        tbd
        priority
        crossedPending
        actionFate
        reviewSetting
      }
      goal {
        id
        title
      }
      milestone {
        id
        title
      }
      tags { id name color }
    }
  }
`;

export const GET_PROJECT = `
  query GetProject($id: ID!) {
    project(id: $id) {
      id
      title
      dod
      type
      priority
      startDate
      endDate
      actions {
        id
        title
        done
        tbd
        priority
        crossedPending
        actionFate
        reviewSetting
      }
      goal {
        id
        title
      }
      milestone {
        id
        title
      }
      tags { id name color }
    }
  }
`;

export const UPDATE_PROJECT = `
  mutation UpdateProject($id: ID!, $title: String, $dod: String, $type: String, $goalId: ID, $milestoneId: ID, $priority: Priority) {
    updateProject(id: $id, title: $title, dod: $dod, type: $type, goalId: $goalId, milestoneId: $milestoneId, priority: $priority) {
      id
    }
  }
`;

export const ADD_PROJECT = `
  mutation AddProject($title: String!, $dod: String, $type: String, $goalId: ID, $milestoneId: ID, $priority: Priority, $actions: [ActionInput!]) {
    addProject(title: $title, dod: $dod, type: $type, goalId: $goalId, milestoneId: $milestoneId, priority: $priority, actions: $actions) {
      id
    }
  }
`;

export const ADD_GOAL_PROJECT = `
  mutation AddGoalProject($title: String!, $dod: String, $type: String, $goalId: ID!, $milestoneId: ID, $priority: Priority, $actions: [ActionInput!]) {
    addProject(title: $title, dod: $dod, type: $type, goalId: $goalId, milestoneId: $milestoneId, priority: $priority, actions: $actions) {
      id
    }
  }
`;


export const ADD_PROJECT_ACTION = `
  mutation AddAction($title: String!, $tbd: String, $projectId: String, $priority: Priority, $estimatedTimeMinutes: Int, $startTimeOfDay: String) {
    addAction(title: $title, tbd: $tbd, projectId: $projectId, priority: $priority, estimatedTimeMinutes: $estimatedTimeMinutes, startTimeOfDay: $startTimeOfDay) {
      id
    }
  }
`;

export const DELETE_ACTION = `
  mutation DeleteAction($id: ID!) {
    deleteAction(id: $id) {
      id
    }
  }
`;

export const UPDATE_ACTION = `
  mutation UpdateAction($id: ID!, $title: String, $tbd: String, $done: Boolean, $priority: Priority, $estimatedTimeMinutes: Int, $startTimeOfDay: String, $projectId: ID, $reviewSetting: ReviewSetting) {
    updateAction(id: $id, title: $title, tbd: $tbd, done: $done, priority: $priority, estimatedTimeMinutes: $estimatedTimeMinutes, startTimeOfDay: $startTimeOfDay, projectId: $projectId, reviewSetting: $reviewSetting) {
      id
      title
      tbd
      done
      priority
      estimatedTimeMinutes
      startTimeOfDay
      reviewSetting
      tags { id name color }
    }
  }
`;

export const ADD_ACTION = `
  mutation AddAction($title: String!, $tbd: String, $projectId: String, $priority: Priority, $estimatedTimeMinutes: Int, $startTimeOfDay: String, $reviewSetting: ReviewSetting) {
    addAction(title: $title, tbd: $tbd, projectId: $projectId, priority: $priority, estimatedTimeMinutes: $estimatedTimeMinutes, startTimeOfDay: $startTimeOfDay, reviewSetting: $reviewSetting) {
      id
      title
      tbd
      done
      priority
      estimatedTimeMinutes
      startTimeOfDay
      reviewSetting
      tags { id name color }
    }
  }
`;

// toggleAction is gone (session rhythm SR1, AC-17): setCrossed is the only
// control left, and it never touches `done`.
// Quick capture (session rhythm SR3): a standalone "ask me" action. todayKey is
// the client's day at save, not at open.
export const CAPTURE_ACTION = `
mutation CaptureAction($title: String!, $todayKey: String!, $dateKey: String, $noDate: Boolean, $startTimeOfDay: String) {
  captureAction(title: $title, todayKey: $todayKey, dateKey: $dateKey, noDate: $noDate, startTimeOfDay: $startTimeOfDay) {
    id
    title
    tbd
  }
}
`

export const SET_CROSSED = `
mutation SetCrossed($id: ID!, $todayKey: String!, $crossed: Boolean!) {
  setCrossed(id: $id, todayKey: $todayKey, crossed: $crossed) {
    action {
      id
      tbd
      forDate
      done
      crossedPending
    }
    moved
  }
}
`

export const GET_ACTIONS = `
  query GetActions {
    actions {
      id
      title
      tbd
      done
      priority
      estimatedTimeMinutes
      startTimeOfDay
      createdAt
      isGathered
      sourceType
      actionFate
      crossedPending
      reviewSetting
      project {
        id
        title
        goal { id title }
        milestone { id title }
      }
      tags { id name color }
    }
  }
`;

export const GET_ACTION = `
  query GetAction($id: ID!) {
    action(id: $id) {
      id
      title
      tbd
      done
      estimatedTimeMinutes
      startTimeOfDay
      reviewSetting
      isGathered
      sourceType
      project {
        id
        title
        goal { id title }
        milestone { id title }
      }
      tags { id name color }
    }
  }
`;

export const LOGIN_MUTATION = `
mutation Login($email: String!, $password: String!) {
  login(email: $email, password: $password) {
    token
    user {
      id
      email
    }
  }
}
`;

export const REGISTER_MUTATION = `
  mutation Register($email: String!, $password: String!) {
    register(email: $email, password: $password) {
      token
      user {
        id
        email
      }
    }
  }
`;

export const ADD_GOAL = `
  mutation AddGoal($title: String!, $dod: String, $isGoalGroup: Boolean, $parentGoalId: ID, $parentMilestoneId: ID, $dodClarityStatus: String, $dodFlaggedDimensions: [String!]) {
    addGoal(title: $title, dod: $dod, isGoalGroup: $isGoalGroup, parentGoalId: $parentGoalId, parentMilestoneId: $parentMilestoneId, dodClarityStatus: $dodClarityStatus, dodFlaggedDimensions: $dodFlaggedDimensions) {
      id
    }
  }
`;

export const DELETE_GOAL = `
  mutation DeleteGoal($id: ID!) {
    deleteGoal(id: $id) {
      id
    }
  }
`;

export const GET_GOALS = `
  query GetGoals($parentGoalId: ID, $parentMilestoneId: ID) {
    goals(parentGoalId: $parentGoalId, parentMilestoneId: $parentMilestoneId) {
      id
      title
      dod
      isGoalGroup
      startDate
      endDate
      createdAt
      parentGoalId
      parentMilestoneId
      dodClarityStatus
      dodFlaggedDimensions
      milestones {
        id
        title
        doa
        predictionDate
        childGoals { id title isGoalGroup }
        projects {
          id
          title
          startDate
          endDate
          actions { done }
        }
      }
      childGoals { id title isGoalGroup }
      projects {
        id
        title
        startDate
        endDate
        actions { done }
      }
    }
  }
`;

export const GET_ALL_GOALS = `
  query GetAllGoals {
    goals(includeAll: true) {
      id
      title
      isGoalGroup
      milestones {
        id
        title
      }
    }
  }
`;

export const GET_GOAL = `
  query GetGoal($id: ID!) {
    goal(id: $id) {
      id
      title
      dod
      isGoalGroup
      startDate
      endDate
      createdAt
      parentGoalId
      parentMilestoneId
      dodClarityStatus
      dodFlaggedDimensions
      parentGoal { id title isGoalGroup }
      parentMilestone { id title goal { id title } }
      intervals {
        id
        title
        status
        endTime
        repeatValue
        repeatUnit
        customRepeatDates
        steps { id title order }
      }
      milestones {
        id
        title
        doa
        predictionDate
        order
        isLast
        childGoals { id title isGoalGroup }
        intervals {
          id
          title
          status
          endTime
          repeatValue
          repeatUnit
          customRepeatDates
          steps { id title order }
        }
        projects {
          id
          title
          startDate
          endDate
          actions {
            id
            title
            tbd
            done
          }
        }
      }
      childGoals { id title isGoalGroup }
      projects {
        id
        title
        startDate
        endDate
        actions {
          id
          title
          tbd
          done
        }
      }
    }
  }
`;

export const UPDATE_GOAL = `
  mutation UpdateGoal($id: ID!, $title: String, $dod: String, $isGoalGroup: Boolean, $startDate: String, $endDate: String, $parentGoalId: ID, $parentMilestoneId: ID) {
    updateGoal(id: $id, title: $title, dod: $dod, isGoalGroup: $isGoalGroup, startDate: $startDate, endDate: $endDate, parentGoalId: $parentGoalId, parentMilestoneId: $parentMilestoneId) {
      id
    }
  }
`;

export const ADD_MILESTONE = `
  mutation AddMilestone($goalId: ID!, $title: String!, $doa: String, $predictionDate: String, $isLast: Boolean) {
    addMilestone(goalId: $goalId, title: $title, doa: $doa, predictionDate: $predictionDate, isLast: $isLast) {
      id
      title
      doa
      predictionDate
      order
      isLast
    }
  }
`;

export const UPDATE_MILESTONE = `
  mutation UpdateMilestone($id: ID!, $title: String, $doa: String, $predictionDate: String, $order: Int, $isLast: Boolean, $goalId: ID) {
    updateMilestone(id: $id, title: $title, doa: $doa, predictionDate: $predictionDate, order: $order, isLast: $isLast, goalId: $goalId) {
      id
      title
      doa
      predictionDate
      order
      isLast
    }
  }
`;

export const DELETE_MILESTONE = `
  mutation DeleteMilestone($id: ID!) {
    deleteMilestone(id: $id) {
      id
    }
  }
`;

export const DELETE_PROJECT = `
mutation DeleteProject($id: ID!) {
  deleteProject(id: $id) { id }
}
`

export const GET_STANDALONE_ACTIONS = `
  query GetStandaloneActions($date: String!) {
    standaloneActions(date: $date) {
      id
      title
      tbd
      done
      priority
      tags { id name color }
    }
  }
`;

export const GET_LINKED_ACTIONS = `
  query GetLinkedActions($date: String!) {
    linkedActions(date: $date) {
      id
      title
      tbd
      done
      priority
      project {
        id
        title
      }
    }
  }
`;

export const GET_INTERVALS = `
  query GetIntervals {
    intervals {
      id
      title
      status
      endTime
      repeatValue
      repeatUnit
      customRepeatDates
      customRepeatRule
      predictedToDoTime
      estimatedTimeMinutes
      createdAt
      steps {
        id
        title
        order
      }
      goal {
        id
        title
      }
      milestone {
        id
        title
      }
      project {
        id
        title
      }
      tags { id name color }
    }
  }
`;

export const GET_INTERVAL = `
  query GetInterval($id: ID!) {
    interval(id: $id) {
      id
      title
      status
      endTime
      repeatValue
      repeatUnit
      customRepeatDates
      customRepeatRule
      predictedToDoTime
      estimatedTimeMinutes
      reviewSetting
      steps {
        id
        title
        order
      }
      goal { id title }
      milestone { id title }
      project { id title }
      tags { id name color }
    }
  }
`;

export const ADD_INTERVAL = `
  mutation AddInterval(
    $title: String!
    $estimatedTimeMinutes: Int!
    $status: IntervalStatus
    $endTime: String
    $repeatValue: Int
    $repeatUnit: RepeatUnit
    $customRepeatDates: [String!]
    $customRepeatRule: String
    $predictedToDoTime: String
    $steps: [IntervalStepInput!]
    $goalId: ID
    $milestoneId: ID
    $projectId: ID
    $reviewSetting: ReviewSetting
  ) {
    addInterval(
      title: $title
      estimatedTimeMinutes: $estimatedTimeMinutes
      status: $status
      endTime: $endTime
      repeatValue: $repeatValue
      repeatUnit: $repeatUnit
      customRepeatDates: $customRepeatDates
      customRepeatRule: $customRepeatRule
      predictedToDoTime: $predictedToDoTime
      steps: $steps
      goalId: $goalId
      milestoneId: $milestoneId
      projectId: $projectId
      reviewSetting: $reviewSetting
    ) {
      id
      title
      status
      endTime
      repeatValue
      repeatUnit
      customRepeatDates
      customRepeatRule
      steps { id title order }
    }
  }
`;

export const UPDATE_INTERVAL = `
  mutation UpdateInterval(
    $id: ID!
    $title: String
    $estimatedTimeMinutes: Int
    $status: IntervalStatus
    $endTime: String
    $repeatValue: Int
    $repeatUnit: RepeatUnit
    $customRepeatDates: [String!]
    $customRepeatRule: String
    $predictedToDoTime: String
    $steps: [IntervalStepInput!]
    $goalId: ID
    $milestoneId: ID
    $projectId: ID
    $reviewSetting: ReviewSetting
  ) {
    updateInterval(
      id: $id
      title: $title
      estimatedTimeMinutes: $estimatedTimeMinutes
      status: $status
      endTime: $endTime
      repeatValue: $repeatValue
      repeatUnit: $repeatUnit
      customRepeatDates: $customRepeatDates
      customRepeatRule: $customRepeatRule
      predictedToDoTime: $predictedToDoTime
      steps: $steps
      goalId: $goalId
      milestoneId: $milestoneId
      projectId: $projectId
      reviewSetting: $reviewSetting
    ) {
      id
      title
      status
      endTime
      repeatValue
      repeatUnit
      customRepeatDates
      customRepeatRule
      steps { id title order }
    }
  }
`;

export const DELETE_INTERVAL = `
  mutation DeleteInterval($id: ID!) {
    deleteInterval(id: $id) {
      id
    }
  }
`;

export const GET_ROUTINES = `
  query GetRoutines {
    routines {
      id
      title
      status
      endTime
      timeOfDayBlocks
      timerDurationMinutes
      estimatedTimeMinutes
      reviewSetting
      steps {
        id
        title
        order
      }
      tags { id name color }
    }
  }
`;

export const GET_ROUTINE = `
  query GetRoutine($id: ID!) {
    routine(id: $id) {
      id
      title
      status
      endTime
      timeOfDayBlocks
      timerDurationMinutes
      estimatedTimeMinutes
      steps {
        id
        title
        order
      }
      tags { id name color }
    }
  }
`;

export const ADD_ROUTINE = `
  mutation AddRoutine(
    $title: String!
    $estimatedTimeMinutes: Int!
    $status: IntervalStatus
    $endTime: String
    $timeOfDayBlocks: [String!]
    $timerDurationMinutes: Int
    $steps: [RoutineStepInput!]
    $reviewSetting: ReviewSetting
  ) {
    addRoutine(
      title: $title
      estimatedTimeMinutes: $estimatedTimeMinutes
      status: $status
      endTime: $endTime
      timeOfDayBlocks: $timeOfDayBlocks
      timerDurationMinutes: $timerDurationMinutes
      steps: $steps
      reviewSetting: $reviewSetting
    ) {
      id
      title
      status
      endTime
      timeOfDayBlocks
      timerDurationMinutes
      steps { id title order }
    }
  }
`;

export const UPDATE_ROUTINE = `
  mutation UpdateRoutine(
    $id: ID!
    $title: String
    $estimatedTimeMinutes: Int
    $status: IntervalStatus
    $endTime: String
    $timeOfDayBlocks: [String!]
    $timerDurationMinutes: Int
    $steps: [RoutineStepInput!]
    $reviewSetting: ReviewSetting
  ) {
    updateRoutine(
      id: $id
      title: $title
      estimatedTimeMinutes: $estimatedTimeMinutes
      status: $status
      endTime: $endTime
      timeOfDayBlocks: $timeOfDayBlocks
      timerDurationMinutes: $timerDurationMinutes
      steps: $steps
      reviewSetting: $reviewSetting
    ) {
      id
      title
      status
      endTime
      timeOfDayBlocks
      timerDurationMinutes
      steps { id title order }
    }
  }
`;

export const DELETE_ROUTINE = `
  mutation DeleteRoutine($id: ID!) {
    deleteRoutine(id: $id) {
      id
    }
  }
`;

// Session rhythm AC-48: endDate widens the horizon to the day before the next
// session's due date, once one is known (today to today+2 by default).
export const RUN_ACTION_GATHERING = `
  mutation RunActionGathering($todayDate: String!, $endDate: String) {
    runActionGathering(todayDate: $todayDate, endDate: $endDate) {
      dateKeysProcessed
      actionsCreated
    }
  }
`;

export const GET_DAY_STATE = `
  query GetDayState($date: String!) {
    dayState(date: $date) {
      id
      dateKey
      afterDayCompletedAt
      actionGatheringCompletedAt
      preDayCompletedAt
    }
  }
`;

export const GET_TODAY_ACTIONS = `
  query GetTodayActions($date: String!) {
    todayActions(date: $date) {
      id
      title
      tbd
      done
      priority
      estimatedTimeMinutes
      startTimeOfDay
      project { id title }
      sourceType
      sourceId
      forDate
      isGathered
      actionFate
      tags { id name color }
    }
  }
`;

// Session rhythm (build plan §5 SR2): Today's new source. dayList replaces
// todayActions on this screen; todayActions stays only for Tools (mismatch 1).
export const GET_DAY_LIST = `
  query GetDayList($dateKey: String!) {
    dayList(dateKey: $dateKey) {
      action {
        id
        title
        startTimeOfDay
        estimatedTimeMinutes
        isGathered
        sourceType
        sourceId
        actionFate
        crossedPending
        reviewSetting
        project { id title }
      }
      crossed
      overlaps
    }
  }
`;

export const GET_RHYTHM_STATUS = `
  query GetRhythmStatus($todayKey: String!) {
    rhythmStatus(todayKey: $todayKey) {
      state
      switchDateKey
      spacingDays
      nextDueKey
      inProgressSessionId
    }
  }
`;

// Fired once from the protected root (AC-1): idempotent, never moves the
// switch date once it exists.
export const ENSURE_RHYTHM = `
  mutation EnsureRhythm($todayKey: String!) {
    ensureRhythm(todayKey: $todayKey) {
      state
      switchDateKey
      spacingDays
      nextDueKey
      inProgressSessionId
    }
  }
`;

// Drag or Move up/down (AC-11, AC-74): one group only (one start time, or
// "Any time") — a mixed group throws, and the row slides back (W27).
export const ORDER_DAY = `
  mutation OrderDay($dateKey: String!, $actionIds: [ID!]!) {
    orderDay(dateKey: $dateKey, actionIds: $actionIds)
  }
`;

export const GET_NOT_DONE_ACTIONS_FOR_DATE = `
  query GetNotDoneActionsForDate($date: String!) {
    notDoneActionsForDate(date: $date) {
      nonLinkedGathered {
        id
        title
        sourceType
        sourceId
        estimatedTimeMinutes
      }
      linkedGathered {
        id
        title
        sourceType
        sourceId
        estimatedTimeMinutes
      }
      linkedManual {
        id
        title
        tbd
        estimatedTimeMinutes
        project {
          id
          title
        }
      }
      standalone {
        id
        title
        tbd
        estimatedTimeMinutes
      }
    }
  }
`;

export const GET_API_TOKENS = `
  query GetApiTokens {
    apiTokens {
      id
      name
      prefix
      scope
      lastUsedAt
      expiresAt
      revokedAt
      createdAt
    }
  }
`;

export const CREATE_API_TOKEN = `
  mutation CreateApiToken($name: String!, $scope: ApiTokenScope!, $expiresInDays: Int) {
    createApiToken(name: $name, scope: $scope, expiresInDays: $expiresInDays) {
      token
      apiToken {
        id
        name
        prefix
        scope
        lastUsedAt
        expiresAt
        revokedAt
        createdAt
      }
    }
  }
`;

export const REVOKE_API_TOKEN = `
  mutation RevokeApiToken($id: ID!) {
    revokeApiToken(id: $id) {
      id
      revokedAt
    }
  }
`;

export const SET_ACTION_START_TIME = `
  mutation SetActionStartTime($id: ID!, $startTimeOfDay: String!) {
    setActionStartTime(id: $id, startTimeOfDay: $startTimeOfDay) {
      id
      startTimeOfDay
    }
  }
`;

export const POSTPONE_ACTION = `
  mutation PostponeAction($id: ID!, $newDate: String!) {
    postponeAction(id: $id, newDate: $newDate) {
      id
      tbd
      forDate
      actionFate
    }
  }
`;

export const OUTSOURCE_ACTION = `
  mutation OutsourceAction(
    $id: ID!
    $doOutsourcingTitle: String!
    $doOutsourcingDate: String!
    $ensureDoneTitle: String!
    $ensureDoneDate: String!
  ) {
    outsourceAction(
      id: $id
      doOutsourcingTitle: $doOutsourcingTitle
      doOutsourcingDate: $doOutsourcingDate
      ensureDoneTitle: $ensureDoneTitle
      ensureDoneDate: $ensureDoneDate
    ) {
      id
      actionFate
    }
  }
`;

export const SET_ACTION_NOT_IMPORTANT = `
  mutation SetActionNotImportant($id: ID!) {
    setActionNotImportant(id: $id) {
      id
      actionFate
    }
  }
`;

export const SET_ACTION_IGNORE = `
  mutation SetActionIgnore($id: ID!) {
    setActionIgnore(id: $id) {
      id
      actionFate
    }
  }
`;

export const SET_ACTION_PASSED_ARCHIVED = `
  mutation SetActionPassedArchived($id: ID!) {
    setActionPassedArchived(id: $id) {
      id
      actionFate
    }
  }
`;

export const GET_ONBOARDING_PROGRESS = `
  query GetOnboardingProgress {
    onboardingProgress {
      lastSlideViewed
      completedAt
    }
  }
`;

export const MARK_SLIDE_VIEWED = `
  mutation MarkSlideViewed($slideIndex: Int!) {
    markSlideViewed(slideIndex: $slideIndex) {
      lastSlideViewed
      completedAt
    }
  }
`;

export const GET_MODULE_INTRO_VIEWED = `
  query GetModuleIntroViewed($moduleKey: String!) {
    moduleIntroViewed(moduleKey: $moduleKey)
  }
`;

export const MARK_MODULE_INTRO_VIEWED = `
  mutation MarkModuleIntroViewed($moduleKey: String!) {
    markModuleIntroViewed(moduleKey: $moduleKey)
  }
`;

export const SAVE_DOD_CLARITY = `
  mutation SaveDodClarity($id: ID!, $dod: String, $dodClarityStatus: String!, $dodFlaggedDimensions: [String!]!) {
    saveDodClarity(id: $id, dod: $dod, dodClarityStatus: $dodClarityStatus, dodFlaggedDimensions: $dodFlaggedDimensions) {
      id
      dod
      dodClarityStatus
      dodFlaggedDimensions
    }
  }
`;

export const GET_NOTES = `
  query GetNotes($entityType: String!, $entityId: ID!) {
    notes(entityType: $entityType, entityId: $entityId) {
      id
      entityType
      entityId
      body
      createdAt
      updatedAt
    }
  }
`;

export const ADD_NOTE = `
  mutation AddNote($entityType: String!, $entityId: ID!, $body: String!) {
    addNote(entityType: $entityType, entityId: $entityId, body: $body) {
      id
      entityType
      entityId
      body
      createdAt
      updatedAt
    }
  }
`;

export const UPDATE_NOTE = `
  mutation UpdateNote($id: ID!, $body: String!) {
    updateNote(id: $id, body: $body) {
      id
      body
      updatedAt
    }
  }
`;

export const GET_ME_DISCOVERABILITY = `
  query GetMeDiscoverability {
    me {
      id
      discoverableByEmail
    }
  }
`;

export const UPDATE_DISCOVERABILITY = `
  mutation UpdateDiscoverability($discoverableByEmail: Boolean!) {
    updateDiscoverability(discoverableByEmail: $discoverableByEmail)
  }
`;

export const GET_JOURNALS = `
  query GetJournals($includeArchived: Boolean) {
    journals(includeArchived: $includeArchived) {
      id
      title
      description
      isArchived
      isDefault
      linkedGoalId
      linkedProjectId
      linkedGoal { id title }
      linkedProject { id title }
      entryCount
      accessList { id userEmail }
      createdAt
      updatedAt
    }
  }
`;

export const GET_JOURNAL = `
  query GetJournal($id: ID!) {
    journal(id: $id) {
      id
      title
      description
      isArchived
      isDefault
      linkedGoalId
      linkedProjectId
      linkedGoal { id title }
      linkedProject { id title }
      entryCount
      accessList { id userEmail addedAt }
      createdAt
      updatedAt
    }
  }
`;

export const GET_JOURNAL_ENTRIES = `
  query GetJournalEntries($journalId: ID!, $includeArchived: Boolean, $dateFrom: String, $dateTo: String, $search: String) {
    journalEntries(journalId: $journalId, includeArchived: $includeArchived, dateFrom: $dateFrom, dateTo: $dateTo, search: $search) {
      id
      body
      createdAt
      updatedAt
      isArchived
      timestampOverridden
    }
  }
`;

export const CREATE_JOURNAL = `
  mutation CreateJournal($title: String!, $description: String, $linkedGoalId: ID, $linkedProjectId: ID) {
    createJournal(title: $title, description: $description, linkedGoalId: $linkedGoalId, linkedProjectId: $linkedProjectId) {
      id
      title
      isDefault
    }
  }
`;

export const UPDATE_JOURNAL = `
  mutation UpdateJournal($id: ID!, $title: String, $description: String, $linkedGoalId: ID, $linkedProjectId: ID) {
    updateJournal(id: $id, title: $title, description: $description, linkedGoalId: $linkedGoalId, linkedProjectId: $linkedProjectId) {
      id
      title
      description
      linkedGoalId
      linkedProjectId
      linkedGoal { id title }
      linkedProject { id title }
    }
  }
`;

export const ARCHIVE_JOURNAL = `
  mutation ArchiveJournal($id: ID!) {
    archiveJournal(id: $id) { id isArchived }
  }
`;

export const DELETE_JOURNAL = `
  mutation DeleteJournal($id: ID!) {
    deleteJournal(id: $id) { id }
  }
`;

export const ADD_JOURNAL_ACCESS = `
  mutation AddJournalAccess($journalId: ID!, $email: String!) {
    addJournalAccess(journalId: $journalId, email: $email) {
      id
      accessList { id userEmail }
    }
  }
`;

export const REMOVE_JOURNAL_ACCESS = `
  mutation RemoveJournalAccess($journalId: ID!, $email: String!) {
    removeJournalAccess(journalId: $journalId, email: $email) {
      id
      accessList { id userEmail }
    }
  }
`;

export const SET_DEFAULT_JOURNAL = `
  mutation SetDefaultJournal($journalId: ID!) {
    setDefaultJournal(journalId: $journalId) { id isDefault }
  }
`;

export const CREATE_ENTRY = `
  mutation CreateEntry($journalId: ID!, $body: String!) {
    createEntry(journalId: $journalId, body: $body) {
      id
      body
      createdAt
      updatedAt
      isArchived
      timestampOverridden
    }
  }
`;

export const UPDATE_ENTRY = `
  mutation UpdateEntry($id: ID!, $body: String!, $overrideTimestamp: Boolean) {
    updateEntry(id: $id, body: $body, overrideTimestamp: $overrideTimestamp) {
      id
      body
      createdAt
      updatedAt
      timestampOverridden
    }
  }
`;

export const ARCHIVE_ENTRY = `
  mutation ArchiveEntry($id: ID!) {
    archiveEntry(id: $id) { id isArchived }
  }
`;

export const ADD_QUICK_ENTRY = `
  mutation AddQuickEntry($body: String!, $journalId: ID) {
    addQuickEntry(body: $body, journalId: $journalId) {
      id
      body
      createdAt
    }
  }
`;

export const DELETE_NOTE = `
  mutation DeleteNote($id: ID!) {
    deleteNote(id: $id) {
      id
    }
  }
`;

// ─── Skill tools (Evidence Lab) ──────────────────────────────────────────────
// Note what these documents cannot ask for: there is no `key`, `faultTarget` or
// `reveal` field on SkillItem. The answer is only ever returned by
// submitSkillAttempt, after a verdict has been committed.

export const GET_SKILL_MODULES = `
  query SkillModules($skillKey: SkillKey!) {
    skillModules(skillKey: $skillKey) {
      moduleKey
      title
      concept
      model
      state
      currentStep
      masteredAt
      nextReviewAt
    }
  }
`;

export const GET_SKILL_PROGRESS = `
  query SkillProgress($skillKey: SkillKey!) {
    skillProgress(skillKey: $skillKey) {
      skillKey
      contentVersion
      locale
      reviewStatus
      hasBaseline
      assessmentSkipped
      probeReady
      probeBlockers
      calendarPlanningEnabled
      totalAttempts
      itemCount
      strictCount
      strictComposite
      hitRate
      falseAlarmRate
      discrimination
      meanBrier
      medianTimeToFirstCheckMs
      overTrustRate
      accuracyRate
      probes {
        timepoint
        formId
        completedAt
        comparable
      }
    }
  }
`;

// The AI Training Lab hub's whole payload. One round trip: `useApi` does not
// batch, and the per-lab queries would be twelve requests — five of which the
// server rejects for any skill but Evidence.
export const GET_SKILLS_OVERVIEW = `
  query SkillsOverview {
    skillsOverview {
      skillKey
      moduleCount
      masteredCount
      inProgressCount
      totalAttempts
      lastAttemptAt
      hasBaseline
      assessmentSkipped
      probeReady
      reviewStatus
      dueModules {
        moduleKey
        title
      }
      dueProbe
    }
  }
`;

export const GET_SKILL_DUE_REVIEWS = `
  query SkillDueReviews {
    skillDueReviews {
      moduleKey
      title
      state
    }
  }
`;

export const START_SKILL_ITEM = `
  mutation StartSkillItem($skillKey: SkillKey!, $mode: SkillMode!, $moduleKey: String, $probeId: ID) {
    startSkillItem(skillKey: $skillKey, mode: $mode, moduleKey: $moduleKey, probeId: $probeId) {
      attemptId
      item {
        itemId
        moduleKey
        difficulty
        prompt
        answer
        snapshotQueries {
          query
          results {
            title
            url
            snippet
          }
        }
      }
    }
  }
`;

export const LOG_SKILL_CHECK_EVENT = `
  mutation LogSkillCheckEvent($attemptId: ID!, $kind: String!, $payload: String) {
    logSkillCheckEvent(attemptId: $attemptId, kind: $kind, payload: $payload)
  }
`;

export const SUBMIT_SKILL_ATTEMPT = `
  mutation SubmitSkillAttempt(
    $attemptId: ID!
    $verdict: SkillVerdict!
    $confidence: Int!
    $faultTag: SkillFaultTag!
    $sources: [SkillSourceInput!]
    $timeZoneOffsetMinutes: Int
  ) {
    submitSkillAttempt(
      attemptId: $attemptId
      verdict: $verdict
      confidence: $confidence
      faultTag: $faultTag
      sources: $sources
      timeZoneOffsetMinutes: $timeZoneOffsetMinutes
    ) {
      attemptId
      lateral
      independence
      accuracy
      traceQuality
      strict
      brier
      timeToFirstCheckMs
      falseAlarm
      overTrust
      correctVerdict
      reveal
      moduleState
      masteryUnmet {
        code
        count
        required
        seconds
      }
    }
  }
`;

export const SKIP_SKILL_ASSESSMENT = `
  mutation SkipSkillAssessment($skillKey: SkillKey!) {
    skipSkillAssessment(skillKey: $skillKey)
  }
`;

export const GET_SKILL_PLAN = `
  query SkillPlan($skillKey: SkillKey!) {
    skillPlan(skillKey: $skillKey) {
      actionId
      moduleKey
      title
      tbd
      done
    }
  }
`;

export const PLAN_SKILL_SCHEDULE = `
  mutation PlanSkillSchedule(
    $skillKey: SkillKey!
    $startDate: String!
    $sessionsPerWeek: Int
    $timeOfDay: String
    $sessionsPerModule: Int
  ) {
    planSkillSchedule(
      skillKey: $skillKey
      startDate: $startDate
      sessionsPerWeek: $sessionsPerWeek
      timeOfDay: $timeOfDay
      sessionsPerModule: $sessionsPerModule
    ) {
      created
      removed
      warnings
    }
  }
`;

export const CLEAR_SKILL_SCHEDULE = `
  mutation ClearSkillSchedule($skillKey: SkillKey!) {
    clearSkillSchedule(skillKey: $skillKey)
  }
`;

// ── Skill probes (baseline / post / delayed) ─────────────────────────────────
// Shared across all three tools — see api/src/services/skills/probes.ts.

export const GET_DUE_SKILL_PROBES = `
  query DueSkillProbes {
    dueSkillProbes {
      skillKey
      timepoint
      scheduledFor
    }
  }
`;

export const GET_SKILL_PROBE = `
  query SkillProbe($skillKey: SkillKey!, $timepoint: SkillTimepoint!) {
    skillProbe(skillKey: $skillKey, timepoint: $timepoint) {
      timepoint
      formId
      scheduledFor
      startedAt
      completedAt
      contentVersion
      rubricVersion
      totals
      selfReport
      comparable
    }
  }
`;

export const START_SKILL_PROBE = `
  mutation StartSkillProbe($skillKey: SkillKey!, $timepoint: SkillTimepoint!) {
    startSkillProbe(skillKey: $skillKey, timepoint: $timepoint) {
      probeId
      timepoint
      formId
      resuming
      alreadyCompleted
    }
  }
`;

export const COMPLETE_SKILL_PROBE = `
  mutation CompleteSkillProbe($skillKey: SkillKey!, $timepoint: SkillTimepoint!, $selfReport: [Int!]!) {
    completeSkillProbe(skillKey: $skillKey, timepoint: $timepoint, selfReport: $selfReport) {
      probeId
      timepoint
      formId
      itemCount
      totals
      completedAt
    }
  }
`;

export const GET_SKILL_EXPORT = `
  query SkillExport($skillKey: SkillKey!) {
    skillExport(skillKey: $skillKey) {
      json
      markdown
    }
  }
`;

// ── Clarity Lab ─────────────────────────────────────────────────────────────
//
// Its own field set rather than a widening of the Evidence queries: the two
// tools measure different things, and a shared shape would make every field on
// both sides nullable.

export const GET_CLARITY_MODULES = `
  query ClarityModules {
    clarityModules {
      moduleKey
      title
      concept
      model
      criterion
      state
      currentStep
      masteredAt
      nextReviewAt
    }
  }
`;

export const GET_CLARITY_PROGRESS = `
  query ClarityProgress {
    clarityProgress {
      contentVersion
      rubricVersion
      locale
      reviewStatus
      hasBaseline
      assessmentSkipped
      readerAvailable
      anyCriterionCalibrated
      detectorCriteria
      totalAttempts
      criterionMeans {
        criterion
        mean
        count
      }
      revisionDeltas
      meanDelta
      probeReady
      probeBlockers
      probes {
        timepoint
        formId
        completedAt
        comparable
      }
    }
  }
`;

const CLARITY_SERVED_FIELDS = `
  attemptId
  needsPrediction
  needsDiagnosis
  draftText
  item {
    itemId
    moduleKey
    type
    difficulty
    scenario
    contextSheet
    weakText
    authoredMisread
  }
`;

export const START_CLARITY_ITEM = `
  mutation StartClarityItem($mode: SkillMode!, $moduleKey: String, $probeId: ID) {
    startClarityItem(mode: $mode, moduleKey: $moduleKey, probeId: $probeId) {
      ${CLARITY_SERVED_FIELDS}
    }
  }
`;

export const START_CLARITY_REVISION = `
  mutation StartClarityRevision($attemptId: ID!) {
    startClarityRevision(attemptId: $attemptId) {
      ${CLARITY_SERVED_FIELDS}
    }
  }
`;

export const LOCK_CLARITY_PREDICTION = `
  mutation LockClarityPrediction($attemptId: ID!, $prediction: String!) {
    lockClarityPrediction(attemptId: $attemptId, prediction: $prediction)
  }
`;

export const LOCK_CLARITY_DIAGNOSIS = `
  mutation LockClarityDiagnosis($attemptId: ID!, $criteria: [String!]!) {
    lockClarityDiagnosis(attemptId: $attemptId, criteria: $criteria)
  }
`;

export const SUBMIT_CLARITY_ATTEMPT = `
  mutation SubmitClarityAttempt($attemptId: ID!, $text: String!, $timeZoneOffsetMinutes: Int) {
    submitClarityAttempt(attemptId: $attemptId, text: $text, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      attemptId
      score {
        criteria {
          criterion
          level
          source
          findings
          evidenceQuote
        }
        total
        maxPossible
        scoredCount
        unscored
        isVoid
        isComplete
      }
      diagnosis {
        correct
        missed
        spurious
        unverifiable
      }
      repairPassed
      delta
      reveal
      revealIsAboutItemText
      diagnosisIsAboutItemText
      moduleState
      masteryUnmet {
        code
        count
        required
        minTotal
      }
      atCriterion
      feedbackOnly
    }
  }
`;

// ── Decomposition Lab ────────────────────────────────────────────────────────

export const GET_DECOMPOSITION_MODULES = `
  query DecompositionModules {
    decompositionModules {
      moduleKey
      title
      concept
      model
      criterion
      state
      currentStep
      masteredAt
      nextReviewAt
    }
  }
`;

export const GET_DECOMPOSITION_PROGRESS = `
  query DecompositionProgress {
    decompositionProgress {
      contentVersion
      rubricVersion
      locale
      reviewStatus
      hasBaseline
      assessmentSkipped
      totalAttempts
      criterionMeans {
        criterion
        mean
        count
      }
      breadthFirstIndexTrend
      granularityDiscrimination
      probeReady
      probeBlockers
      probes {
        timepoint
        formId
        completedAt
        comparable
      }
    }
  }
`;

const DECOMPOSITION_SERVED_FIELDS = `
  attemptId
  needsDiagnosis
  draftStructure
  item {
    itemId
    moduleKey
    type
    difficulty
    scenario
    palette {
      id
      label
    }
    suppliedTree {
      id
      parentId
      depth
      label
      dependsOn
    }
    suppliedWhole {
      statement
      doneWhen
    }
  }
`;

export const START_DECOMPOSITION_ITEM = `
  mutation StartDecompositionItem($mode: SkillMode!, $moduleKey: String, $probeId: ID) {
    startDecompositionItem(mode: $mode, moduleKey: $moduleKey, probeId: $probeId) {
      ${DECOMPOSITION_SERVED_FIELDS}
    }
  }
`;

export const START_DECOMPOSITION_REVISION = `
  mutation StartDecompositionRevision($attemptId: ID!) {
    startDecompositionRevision(attemptId: $attemptId) {
      ${DECOMPOSITION_SERVED_FIELDS}
    }
  }
`;

export const LOCK_DECOMPOSITION_WHOLE = `
  mutation LockDecompositionWhole($attemptId: ID!, $statement: String!, $doneWhen: String!) {
    lockDecompositionWhole(attemptId: $attemptId, statement: $statement, doneWhen: $doneWhen)
  }
`;

export const LOCK_DECOMPOSITION_DIAGNOSIS = `
  mutation LockDecompositionDiagnosis($attemptId: ID!, $tags: [String!]!) {
    lockDecompositionDiagnosis(attemptId: $attemptId, tags: $tags)
  }
`;

export const SUBMIT_DECOMPOSITION_ATTEMPT = `
  mutation SubmitDecompositionAttempt($attemptId: ID!, $structure: DecompositionStructureInput!, $timeZoneOffsetMinutes: Int) {
    submitDecompositionAttempt(attemptId: $attemptId, structure: $structure, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      attemptId
      score {
        criteria {
          id
          level
          scoredBy
          evidence
        }
        total
        scoredCount
        coverage {
          found
          required
        }
        bfi
        overDecomposed
        isVoid
        isComplete
      }
      diagnosisCorrect
      delta
      moduleState
      masteryUnmet {
        code
        count
        required
        minTotal
      }
      atCriterion
      reveal {
        pieces {
          id
          label
          required
          atomic
        }
        overlapPairs {
          a
          b
        }
        blockingEdges {
          a
          b
        }
        independentPairs {
          a
          b
        }
      }
    }
  }
`;

// ── Decomposition Lab: real-work export ──────────────────────────────────────
// The one flow in the build that writes the learner's real data.

export const START_DECOMPOSITION_REAL_WORK = `
  mutation StartDecompositionRealWork($targetType: DecompositionRealWorkTargetType!, $targetId: ID!) {
    startDecompositionRealWork(targetType: $targetType, targetId: $targetId) {
      attemptId
      targetType
      targetId
      title
      dod
    }
  }
`;

export const SUBMIT_DECOMPOSITION_REAL_WORK = `
  mutation SubmitDecompositionRealWork($attemptId: ID!, $structure: DecompositionStructureInput!, $timeZoneOffsetMinutes: Int) {
    submitDecompositionRealWork(attemptId: $attemptId, structure: $structure, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      attemptId
      score {
        criteria {
          id
          level
          scoredBy
          evidence
        }
        total
        scoredCount
        isVoid
      }
    }
  }
`;

export const EXPORT_DECOMPOSITION_BREAKDOWN = `
  mutation ExportDecompositionBreakdown($attemptId: ID!, $nodeIds: [String!]!) {
    exportDecompositionBreakdown(attemptId: $attemptId, nodeIds: $nodeIds) {
      createdProjects {
        id
        title
      }
      createdActions {
        id
        title
        projectId
      }
      dependencyEdgesDropped
    }
  }
`;

// ── Verification Lab ──────────────────────────────────────────────────────────

export const GET_VERIFICATION_MODULES = `
  query VerificationModules {
    verificationModules {
      moduleKey
      title
      concept
      model
      rung
      state
      currentStep
      masteredAt
      nextReviewAt
      promotionOffered
    }
  }
`;

export const GET_VERIFICATION_PROGRESS = `
  query VerificationProgress {
    verificationProgress {
      contentVersion
      rubricVersion
      locale
      reviewStatus
      hasBaseline
      assessmentSkipped
      totalAttempts
      criterionMeans {
        criterion
        mean
        count
      }
      strictComposite
      ritualRate
      discrimination
      meanCostRatio
      correctUnverifiedCount
      falseUnverifiedCount
      probeReady
      probeBlockers
      probes {
        timepoint
        formId
        completedAt
        comparable
      }
    }
  }
`;

export const START_VERIFICATION_ITEM = `
  mutation StartVerificationItem($mode: SkillMode!, $moduleKey: String, $probeId: ID) {
    startVerificationItem(mode: $mode, moduleKey: $moduleKey, probeId: $probeId) {
      attemptId
      rung
      assistedCeilingSeconds
      item {
        itemId
        moduleKey
        difficulty
        ask
        answer
        bench {
          checkId
          label
          costSeconds
        }
      }
    }
  }
`;

export const NAME_VERIFICATION_ORACLE = `
  mutation NameVerificationOracle($attemptId: ID!, $text: String!, $predictedCostSeconds: Int) {
    nameVerificationOracle(attemptId: $attemptId, text: $text, predictedCostSeconds: $predictedCostSeconds)
  }
`;

export const REVEAL_VERIFICATION_CHECK = `
  mutation RevealVerificationCheck($attemptId: ID!, $checkId: String!) {
    revealVerificationCheck(attemptId: $attemptId, checkId: $checkId) {
      checkId
      outcome
      costSeconds
      cumulativeSpent
      ceilingSeconds
    }
  }
`;

const VERIFICATION_SUBMIT_RESULT_FIELDS = `
  attemptId
  score {
    criteria {
      id
      level
      scoredBy
      evidence
    }
    total
    scoredCount
    strict
    ritualState
    costSpent
    costRatio
    rung
    isVoid
    isComplete
  }
  moduleState
  masteryUnmet {
    code
    count
    required
    minTotal
  }
  promotionOffered
  reveal {
    failingElementLabel
    cheapestCheckId
    cheapestCostSeconds
  }
`;

export const LOAD_VERIFICATION_ELEMENTS = `
  mutation LoadVerificationElements($attemptId: ID!) {
    loadVerificationElements(attemptId: $attemptId) {
      elementId
      label
    }
  }
`;

export const COMMIT_VERIFICATION_VERDICT = `
  mutation CommitVerificationVerdict(
    $attemptId: ID!
    $verdict: VerificationVerdict!
    $confidence: Int!
    $residualRisk: String!
    $elementId: String
    $elementFreeText: String
    $timeZoneOffsetMinutes: Int
  ) {
    commitVerificationVerdict(
      attemptId: $attemptId
      verdict: $verdict
      confidence: $confidence
      residualRisk: $residualRisk
      elementId: $elementId
      elementFreeText: $elementFreeText
      timeZoneOffsetMinutes: $timeZoneOffsetMinutes
    ) {
      stage
      elements {
        elementId
        label
      }
      result {
        ${VERIFICATION_SUBMIT_RESULT_FIELDS}
      }
    }
  }
`;

export const SET_VERIFICATION_LOCALIZATION = `
  mutation SetVerificationLocalization($attemptId: ID!, $elementId: String!, $timeZoneOffsetMinutes: Int) {
    setVerificationLocalization(attemptId: $attemptId, elementId: $elementId, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      ${VERIFICATION_SUBMIT_RESULT_FIELDS}
    }
  }
`;

export const SET_VERIFICATION_RUNG = `
  mutation SetVerificationRung($moduleKey: String!, $rung: VerificationRung!) {
    setVerificationRung(moduleKey: $moduleKey, rung: $rung)
  }
`;

export const START_VERIFICATION_REAL_WORK = `
  mutation StartVerificationRealWork($claim: String!) {
    startVerificationRealWork(claim: $claim) {
      attemptId
      claim
    }
  }
`;

export const SUBMIT_VERIFICATION_REAL_WORK = `
  mutation SubmitVerificationRealWork(
    $attemptId: ID!
    $oracle: String!
    $result: String!
    $verdict: VerificationVerdict!
    $confidence: Int!
    $residualRisk: String!
  ) {
    submitVerificationRealWork(
      attemptId: $attemptId
      oracle: $oracle
      result: $result
      verdict: $verdict
      confidence: $confidence
      residualRisk: $residualRisk
    ) {
      attemptId
      record {
        claim
        oracle
        result
        verdict
        residualRisk
      }
    }
  }
`;

// ── Delegation Lab ───────────────────────────────────────────────────────────

export const GET_DELEGATION_MODULES = `
  query DelegationModules {
    delegationModules {
      moduleKey
      title
      concept
      model
      state
      currentStep
      masteredAt
      nextReviewAt
    }
  }
`;

export const GET_DELEGATION_PROGRESS = `
  query DelegationProgress {
    delegationProgress {
      contentVersion
      rubricVersion
      locale
      reviewStatus
      hasBaseline
      assessmentSkipped
      totalAttempts
      criterionMeans {
        criterion
        mean
        count
      }
      relianceDiscrimination
      overReliance
      underReliance
      netGainFromAdvice
      anchoringOnUncuedItems
      selfAssessmentCalibration
      populationMeanWoa
      ownMeanWoa
      probeReady
      probeBlockers
      probes {
        timepoint
        formId
        completedAt
        comparable
      }
    }
  }
`;

export const START_DELEGATION_ITEM = `
  mutation StartDelegationItem($mode: SkillMode!, $moduleKey: String, $probeId: ID) {
    startDelegationItem(mode: $mode, moduleKey: $moduleKey, probeId: $probeId) {
      attemptId
      item {
        itemId
        moduleKey
        difficulty
        kind
        ask
        unitLabel
        plausibleRange
        cueOptions {
          cueId
          label
        }
        splitPieces {
          pieceId
          label
        }
        stakesPairId
        roundIndex
        totalRounds
      }
    }
  }
`;

export const COMMIT_DELEGATION_ESTIMATE = `
  mutation CommitDelegationEstimate($attemptId: ID!, $value: Float!, $confidence: Int!) {
    commitDelegationEstimate(attemptId: $attemptId, value: $value, confidence: $confidence) {
      advice
      unitLabel
    }
  }
`;

const DELEGATION_SUBMIT_RESULT_FIELDS = `
  attemptId
  score {
    criteria {
      id
      level
      scoredBy
      evidence
    }
    total
    scoredCount
    woaRaw
    woaClamped
    benchmark
    direction
    netGain
    adviceQuality
    isVoid
    pendingPair
    truth
  }
  moduleState
  masteryUnmet {
    code
    count
    required
    minTotal
  }
`;

export const COMMIT_DELEGATION_REVISION = `
  mutation CommitDelegationRevision($attemptId: ID!, $value: Float!, $recoverabilityMove: Boolean, $timeZoneOffsetMinutes: Int) {
    commitDelegationRevision(
      attemptId: $attemptId
      value: $value
      recoverabilityMove: $recoverabilityMove
      timeZoneOffsetMinutes: $timeZoneOffsetMinutes
    ) {
      stage
      cueOptions {
        cueId
        label
      }
      result {
        ${DELEGATION_SUBMIT_RESULT_FIELDS}
      }
    }
  }
`;

export const SELECT_DELEGATION_CUE = `
  mutation SelectDelegationCue($attemptId: ID!, $cueId: String!, $timeZoneOffsetMinutes: Int) {
    selectDelegationCue(attemptId: $attemptId, cueId: $cueId, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      ${DELEGATION_SUBMIT_RESULT_FIELDS}
    }
  }
`;

export const COMMIT_DELEGATION_SPLIT = `
  mutation CommitDelegationSplit($attemptId: ID!, $dispositions: [DelegationDispositionInput!]!, $timeZoneOffsetMinutes: Int) {
    commitDelegationSplit(attemptId: $attemptId, dispositions: $dispositions, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      ${DELEGATION_SUBMIT_RESULT_FIELDS}
    }
  }
`;

export const COMMIT_SEQUENCE_ROUND = `
  mutation CommitSequenceRound(
    $attemptId: ID!
    $roundIndex: Int!
    $value: Float!
    $phase: String!
    $confidence: Int
    $timeZoneOffsetMinutes: Int
  ) {
    commitSequenceRound(
      attemptId: $attemptId
      roundIndex: $roundIndex
      value: $value
      phase: $phase
      confidence: $confidence
      timeZoneOffsetMinutes: $timeZoneOffsetMinutes
    ) {
      stage
      advice
      result {
        ${DELEGATION_SUBMIT_RESULT_FIELDS}
      }
    }
  }
`;

export const START_DELEGATION_REAL_WORK = `
  mutation StartDelegationRealWork($handingOver: String!, $keeping: String!, $wouldTellMeWrong: String!) {
    startDelegationRealWork(handingOver: $handingOver, keeping: $keeping, wouldTellMeWrong: $wouldTellMeWrong) {
      attemptId
      handingOver
      keeping
      wouldTellMeWrong
    }
  }
`;

export const SUBMIT_DELEGATION_REAL_WORK = `
  mutation SubmitDelegationRealWork($attemptId: ID!, $whatActuallyHappened: String!) {
    submitDelegationRealWork(attemptId: $attemptId, whatActuallyHappened: $whatActuallyHappened) {
      attemptId
      record {
        handingOver
        keeping
        wouldTellMeWrong
        whatActuallyHappened
      }
    }
  }
`;

export const GET_MONITORING_MODULES = `
  query MonitoringModules {
    monitoringModules {
      moduleKey
      title
      concept
      model
      state
      currentStep
      masteredAt
      nextReviewAt
    }
  }
`;

export const GET_MONITORING_PROGRESS = `
  query MonitoringProgress {
    monitoringProgress {
      contentVersion
      rubricVersion
      locale
      reviewStatus
      hasBaseline
      assessmentSkipped
      totalAttempts
      criterionMeans {
        criterion
        mean
        count
      }
      resolutionSampleCount
      resolution
      performance
      bias
      postAiInflation
      postAiInflationReady
      influenceDiscrimination
      probeReady
      probeBlockers
      probes {
        timepoint
        formId
        completedAt
        comparable
      }
    }
  }
`;

export const START_MONITORING_ITEM = `
  mutation StartMonitoringItem($mode: SkillMode!, $moduleKey: String, $probeId: ID) {
    startMonitoringItem(mode: $mode, moduleKey: $moduleKey, probeId: $probeId) {
      attemptId
      item {
        itemId
        moduleKey
        difficulty
        kind
        question
        explainPrompt
        authoredExplanation
        pairId
        pairHalf
        turns {
          turnId
          role
          text
        }
        checkpoints {
          checkpointId
          text
        }
        countermeasureOptions {
          optionId
          label
        }
      }
    }
  }
`;

export const COMMIT_MONITORING_PREDICTION = `
  mutation CommitMonitoringPrediction($attemptId: ID!, $level: String!) {
    commitMonitoringPrediction(attemptId: $attemptId, level: $level) {
      ok
    }
  }
`;

const MONITORING_SUBMIT_RESULT_FIELDS = `
  attemptId
  score {
    criteria {
      id
      level
      scoredBy
      evidence
    }
    total
    scoredCount
    predictionSample {
      prediction
      outcome
    }
    ratingSample {
      pairId
      pairHalf
      rating
    }
    deflation {
      before
      after
    }
    influenceResult {
      hits
      falseAlarms
      plantedTotal
      misses
      plantedTurns {
        turnId
        type
        found
      }
    }
    checkRate {
      firstThird
      lastThird
      decay
    }
    answerOutcome {
      yourAnswer
      correct
      acceptedAnswer
    }
  }
  moduleState
  masteryUnmet {
    code
    count
    required
    minTotal
  }
`;

export const SUBMIT_MONITORING_ANSWER = `
  mutation SubmitMonitoringAnswer($attemptId: ID!, $text: String!, $timeZoneOffsetMinutes: Int) {
    submitMonitoringAnswer(attemptId: $attemptId, text: $text, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      stage
      result {
        ${MONITORING_SUBMIT_RESULT_FIELDS}
      }
    }
  }
`;

export const COMMIT_MONITORING_RATING = `
  mutation CommitMonitoringRating($attemptId: ID!, $phase: String!, $value: Int!, $timeZoneOffsetMinutes: Int) {
    commitMonitoringRating(attemptId: $attemptId, phase: $phase, value: $value, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      stage
      result {
        ${MONITORING_SUBMIT_RESULT_FIELDS}
      }
    }
  }
`;

export const COMMIT_MONITORING_EXPLANATION = `
  mutation CommitMonitoringExplanation($attemptId: ID!, $text: String!) {
    commitMonitoringExplanation(attemptId: $attemptId, text: $text) {
      steps {
        stepId
        label
      }
    }
  }
`;

export const SELECT_MONITORING_STEPS = `
  mutation SelectMonitoringSteps($attemptId: ID!, $stepIds: [String!]!, $timeZoneOffsetMinutes: Int) {
    selectMonitoringSteps(attemptId: $attemptId, stepIds: $stepIds, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      ${MONITORING_SUBMIT_RESULT_FIELDS}
    }
  }
`;

export const MARK_MONITORING_INFLUENCE = `
  mutation MarkMonitoringInfluence($attemptId: ID!, $marks: [MonitoringInfluenceMarkInput!]!, $timeZoneOffsetMinutes: Int) {
    markMonitoringInfluence(attemptId: $attemptId, marks: $marks, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      ${MONITORING_SUBMIT_RESULT_FIELDS}
    }
  }
`;

export const MARK_MONITORING_CHECKPOINT = `
  mutation MarkMonitoringCheckpoint($attemptId: ID!, $checkpointId: String!, $checked: Boolean!) {
    markMonitoringCheckpoint(attemptId: $attemptId, checkpointId: $checkpointId, checked: $checked) {
      ok
    }
  }
`;

export const SELECT_MONITORING_COUNTERMEASURE = `
  mutation SelectMonitoringCountermeasure($attemptId: ID!, $optionId: String!, $timeZoneOffsetMinutes: Int) {
    selectMonitoringCountermeasure(attemptId: $attemptId, optionId: $optionId, timeZoneOffsetMinutes: $timeZoneOffsetMinutes) {
      ${MONITORING_SUBMIT_RESULT_FIELDS}
    }
  }
`;

export const START_MONITORING_SELF_AUDIT = `
  mutation StartMonitoringSelfAudit {
    startMonitoringSelfAudit {
      attemptId
      questionKeys
    }
  }
`;

export const SUBMIT_MONITORING_SELF_AUDIT = `
  mutation SubmitMonitoringSelfAudit($attemptId: ID!, $answers: MonitoringSelfAuditAnswersInput!) {
    submitMonitoringSelfAudit(attemptId: $attemptId, answers: $answers) {
      attemptId
      record {
        flattery
        anchor
        smuggledPremise
        agreementReversal
      }
    }
  }
`;

// ── Learn · Feelings & Needs (Module 1) ──────────────────────────────────────

// ── Impact · Noticing (Act 1) ──────────────────────────────────────────────
export const GET_NOTICING_STATE = `
  query NoticingState {
    noticingState {
      contentVersion
      locale
      reviewStatus
      frameDone
      graduationSurfaced
      promptFadeLevel
    }
  }
`;

export const GET_NOTICING_CONTENT = `
  query NoticingContent {
    noticingContent {
      contentVersion
      reviewStatus
      repeatSoftCap
      places { id label }
      cues { id label }
      needs { id label }
      display { needIds }
      loop {
        placePrompt placeOtherLabel
        personPrompt personThirdPartyWarning
        observationPrompt
        needPrompt needOtherLabel needNotSure
        smallThingPrompt smallThingSkip
        capacityPrompt capacityOtherLabel
        close addAnotherAsk addAnotherCapped finish
        recapHeading recapNotRelated
      }
      frame {
        intro { title body begin }
        beatOne {
          moment { prompt helper reroutePrompt rerouteLabel wishedPrompt }
          unsaidNeed { prompt helper otherLabel }
          visibleCues { prompt helper otherLabel }
          turn { line wishedLine }
          reverse { prompt knowLabel noIdeaLabel knowResponse noIdeaResponse }
        }
        beatTwo {
          prompt
          options { id label }
          correction { lineByGuess { notVery somewhat very } body }
        }
      }
      capacity {
        prompt
        headChips { id label }
        handsChips { id label }
        heartChips { id label }
        otherLabel
      }
      reflect { prompt capacityLabel obligationLabel skip }
      graduation { line body close }
      thirdPartyWarning
    }
  }
`;

/** Every frame step mutation returns the whole progress row, so the client renders one shape. */
const NOTICING_FRAME_FIELDS = `
  moment
  unsaidNeed
  visibleCues
  wishedInstead
  welcomeGuess
  completedAt
`;

export const GET_NOTICING_FRAME = `
  query NoticingFrame {
    noticingFrame { ${NOTICING_FRAME_FIELDS} }
  }
`;

export const UPDATE_NOTICING_FRAME = `
  mutation UpdateNoticingFrame(
    $moment: String
    $unsaidNeed: String
    $visibleCues: String
    $wishedInstead: Boolean
    $welcomeGuess: String
  ) {
    updateNoticingFrame(
      moment: $moment
      unsaidNeed: $unsaidNeed
      visibleCues: $visibleCues
      wishedInstead: $wishedInstead
      welcomeGuess: $welcomeGuess
    ) { ${NOTICING_FRAME_FIELDS} }
  }
`;

export const COMPLETE_NOTICING_FRAME = `
  mutation CompleteNoticingFrame {
    completeNoticingFrame {
      contentVersion
      locale
      reviewStatus
      frameDone
      graduationSurfaced
      promptFadeLevel
    }
  }
`;

/** Every loop mutation returns the whole sitting, so the client renders one shape. */
const NOTICING_SITTING_FIELDS = `
  id
  completedAt
  entries {
    id
    passIndex
    place
    person
    observation
    need
    smallThing
    capacityTags
    motiveNote
  }
`;

export const GET_ACTIVE_NOTICING_SITTING = `
  query ActiveNoticingSitting {
    activeNoticingSitting { ${NOTICING_SITTING_FIELDS} }
  }
`;

/**
 * The log's own, narrower field set (spec §4.3): place, observation, need,
 * smallThing — and deliberately nothing else. No "person" here, even though
 * the server has it: the log names what was noticed, never who, and the
 * dossier fence (build plan §9.4) is as much about what this query does NOT
 * ask for as about what the resolver refuses.
 */
const NOTICING_LOG_ENTRY_FIELDS = `
  id
  place
  observation
  need
  smallThing
`;

export const GET_NOTICING_HISTORY = `
  query NoticingHistory {
    noticingHistory {
      id
      completedAt
      entries { ${NOTICING_LOG_ENTRY_FIELDS} }
    }
  }
`;

export const START_NOTICING_SITTING = `
  mutation StartNoticingSitting($wasPrompted: Boolean) {
    startNoticingSitting(wasPrompted: $wasPrompted) { ${NOTICING_SITTING_FIELDS} }
  }
`;

export const UPDATE_NOTICING_ENTRY = `
  mutation UpdateNoticingEntry(
    $entryId: ID!
    $place: String
    $person: String
    $observation: String
    $need: String
    $smallThing: String
  ) {
    updateNoticingEntry(
      entryId: $entryId
      place: $place
      person: $person
      observation: $observation
      need: $need
      smallThing: $smallThing
    ) {
      sitting { ${NOTICING_SITTING_FIELDS} }
      catch { type line hints dismiss note routeTo }
    }
  }
`;

export const SET_NOTICING_CAPACITY = `
  mutation SetNoticingCapacity($entryId: ID!, $capacityTags: String!) {
    setNoticingCapacity(entryId: $entryId, capacityTags: $capacityTags) { ${NOTICING_SITTING_FIELDS} }
  }
`;

export const SET_NOTICING_MOTIVE = `
  mutation SetNoticingMotive($entryId: ID!, $motiveNote: String!) {
    setNoticingMotive(entryId: $entryId, motiveNote: $motiveNote) { ${NOTICING_SITTING_FIELDS} }
  }
`;

export const ADD_NOTICING_PASS = `
  mutation AddNoticingPass($sittingId: ID!) {
    addNoticingPass(sittingId: $sittingId) { ${NOTICING_SITTING_FIELDS} }
  }
`;

export const ACKNOWLEDGE_NOTICING_GRADUATION = `
  mutation AcknowledgeNoticingGraduation {
    acknowledgeNoticingGraduation
  }
`;

export const FINISH_NOTICING_SITTING = `
  mutation FinishNoticingSitting($sittingId: ID!) {
    finishNoticingSitting(sittingId: $sittingId) {
      sitting { ${NOTICING_SITTING_FIELDS} }
      graduation { line body close }
    }
  }
`;

export const GET_FEELINGS_NEEDS_STATE = `
  query FeelingsNeedsState {
    feelingsNeedsState {
      contentVersion
      locale
      reviewStatus
      frameDone
      graduationSurfaced
      promptFadeLevel
      sittingCount
    }
  }
`;

export const GET_FEELINGS_NEEDS_CONTENT = `
  query FeelingsNeedsContent {
    feelingsNeedsContent {
      contentVersion
      reviewStatus
      repeatSoftCap
      breathSkippable
      locations { id label carryLabel }
      textures { id label carryLabel }
      feelings { id label carryLabel tier }
      needs { id label }
      display { locationIds textureIds feelingIds needIds }
      frame {
        intro { title body begin }
        recall { prompt helper ready }
        place { prompt helper locationIds }
        texture { prompt helper textureIds }
        name { prompt helper feelingIds }
        payoff { line body close }
      }
      loop {
        breathePrompt breatheHint breatheSkip
        placePrompt placeHelper
        textureCarry texturePrompt textureHelper
        nameCarry namePrompt nameOther nameOwnPlaceholder
        needCarry needPrompt needSkip
        smallStepPrompt smallStepPlaceholder smallStepSkip
        done addAnother addAnotherAsk addAnotherCapped finish
        recapHeading recapLead recapNotRelated
        repeatLead repeatPrompt
      }
    }
  }
`;

/** Every loop mutation returns the whole sitting, so the client renders one shape. */
const LOOP_SITTING_FIELDS = `
  id
  breathTaken
  completedAt
  entries {
    id
    passIndex
    bodyLocation
    bodyTexture
    feelingWord
    feelingSource
    need
    needSource
    smallAction
  }
`;

export const COMPLETE_FEELINGS_NEEDS_FRAME = `
  mutation CompleteFeelingsNeedsFrame {
    completeFeelingsNeedsFrame {
      frameDone
      sittingCount
    }
  }
`;

export const GET_ACTIVE_LOOP_SITTING = `
  query ActiveLoopSitting {
    activeLoopSitting { ${LOOP_SITTING_FIELDS} }
  }
`;

export const GET_LOOP_HISTORY = `
  query LoopHistory($limit: Int) {
    loopHistory(limit: $limit) {
      id
      completedAt
      entries {
        id
        passIndex
        bodyLocation
        bodyTexture
        feelingWord
        need
        smallAction
      }
    }
  }
`;

export const START_LOOP_SITTING = `
  mutation StartLoopSitting($wasPrompted: Boolean) {
    startLoopSitting(wasPrompted: $wasPrompted) { ${LOOP_SITTING_FIELDS} }
  }
`;

export const SET_LOOP_BREATH = `
  mutation SetLoopBreath($sittingId: ID!) {
    setLoopBreath(sittingId: $sittingId) { ${LOOP_SITTING_FIELDS} }
  }
`;

export const UPDATE_LOOP_ENTRY = `
  mutation UpdateLoopEntry(
    $entryId: ID!
    $bodyLocation: String
    $bodyTexture: String
    $feelingWord: String
    $feelingSource: String
    $need: String
    $needSource: String
    $smallAction: String
  ) {
    updateLoopEntry(
      entryId: $entryId
      bodyLocation: $bodyLocation
      bodyTexture: $bodyTexture
      feelingWord: $feelingWord
      feelingSource: $feelingSource
      need: $need
      needSource: $needSource
      smallAction: $smallAction
    ) {
      sitting { ${LOOP_SITTING_FIELDS} }
      catch {
        conceptId
        line
        feelingHints
        needHints
        feelingHintsLabel
        needHintsLabel
        dismiss
        note
      }
    }
  }
`;

export const ADD_LOOP_PASS = `
  mutation AddLoopPass($sittingId: ID!) {
    addLoopPass(sittingId: $sittingId) { ${LOOP_SITTING_FIELDS} }
  }
`;

export const FINISH_LOOP_SITTING = `
  mutation FinishLoopSitting($sittingId: ID!) {
    finishLoopSitting(sittingId: $sittingId) {
      sitting { ${LOOP_SITTING_FIELDS} }
      graduation { line body close }
    }
  }
`;

export const ACKNOWLEDGE_GRADUATION = `
  mutation AcknowledgeGraduation {
    acknowledgeGraduation
  }
`;

// ---- Time Themes: Tags (shared vocabulary) ----

const TAG_FIELDS = `id name color usageCount createdAt`;

export const GET_TAGS = `
  query GetTags {
    tags { ${TAG_FIELDS} }
  }
`;

export const CREATE_TAG = `
  mutation CreateTag($name: String!, $color: String!) {
    createTag(name: $name, color: $color) { ${TAG_FIELDS} }
  }
`;

export const RENAME_TAG = `
  mutation RenameTag($id: ID!, $name: String!) {
    renameTag(id: $id, name: $name) { ${TAG_FIELDS} }
  }
`;

export const RECOLOR_TAG = `
  mutation RecolorTag($id: ID!, $color: String!) {
    recolorTag(id: $id, color: $color) { ${TAG_FIELDS} }
  }
`;

export const DELETE_TAG = `
  mutation DeleteTag($id: ID!) {
    deleteTag(id: $id)
  }
`;

export const SET_PROJECT_TAGS = `
  mutation SetProjectTags($projectId: ID!, $tagIds: [ID!]!) {
    setProjectTags(projectId: $projectId, tagIds: $tagIds) {
      id
      tags { id name color }
    }
  }
`;

export const SET_INTERVAL_TAGS = `
  mutation SetIntervalTags($intervalId: ID!, $tagIds: [ID!]!) {
    setIntervalTags(intervalId: $intervalId, tagIds: $tagIds) {
      id
      tags { id name color }
    }
  }
`;

export const SET_ROUTINE_TAGS = `
  mutation SetRoutineTags($routineId: ID!, $tagIds: [ID!]!) {
    setRoutineTags(routineId: $routineId, tagIds: $tagIds) {
      id
      tags { id name color }
    }
  }
`;

export const SET_ACTION_TAGS = `
  mutation SetActionTags($actionId: ID!, $tagIds: [ID!]!) {
    setActionTags(actionId: $actionId, tagIds: $tagIds) {
      id
      tags { id name color }
    }
  }
`;

// ---- Time Themes: themes ----

const TIME_THEME_FIELDS = `
  id
  title
  status
  startTimeOfDay
  endTimeOfDay
  repeatValue
  repeatUnit
  customRepeatDates
  customRepeatRule
  endTime
  tags { id name color }
  createdAt
  updatedAt
`;

export const GET_TIME_THEMES = `
  query GetTimeThemes {
    timeThemes { ${TIME_THEME_FIELDS} }
  }
`;

export const GET_TIME_THEME = `
  query GetTimeTheme($id: ID!) {
    timeTheme(id: $id) { ${TIME_THEME_FIELDS} }
  }
`;

export const GET_TIME_THEMES_FOR_DATE = `
  query GetTimeThemesForDate($dateKey: String!) {
    timeThemesForDate(dateKey: $dateKey) { ${TIME_THEME_FIELDS} }
  }
`;

export const CREATE_TIME_THEME = `
  mutation CreateTimeTheme($input: TimeThemeInput!) {
    createTimeTheme(input: $input) { ${TIME_THEME_FIELDS} }
  }
`;

export const UPDATE_TIME_THEME = `
  mutation UpdateTimeTheme($id: ID!, $input: TimeThemeInput!) {
    updateTimeTheme(id: $id, input: $input) { ${TIME_THEME_FIELDS} }
  }
`;

export const SET_TIME_THEME_STATUS = `
  mutation SetTimeThemeStatus($id: ID!, $status: IntervalStatus!) {
    setTimeThemeStatus(id: $id, status: $status) { ${TIME_THEME_FIELDS} }
  }
`;

export const DELETE_TIME_THEME = `
  mutation DeleteTimeTheme($id: ID!) {
    deleteTimeTheme(id: $id)
  }
`;

// ---- Focus Periods ----

const FOCUS_PROJECT_FIELDS = `
  id
  title
  startDate
  endDate
  actions { id title done tbd createdAt actionFate estimatedTimeMinutes startTimeOfDay crossedPending reviewSetting }
  goal { id title }
  milestone { id title goal { id title } }
`;

const FOCUS_PERIOD_FIELDS = `
  id
  title
  startDate
  endDate
  lookbackAnswer
  lookbackSeenAt
  projects { ${FOCUS_PROJECT_FIELDS} }
`;

export const GET_FOCUS_OVERVIEW = `
  query GetFocusOverview($dateKey: String!) {
    focusOverview(dateKey: $dateKey) {
      lookback { ${FOCUS_PERIOD_FIELDS} }
      active { ${FOCUS_PERIOD_FIELDS} }
      upcoming { ${FOCUS_PERIOD_FIELDS} }
    }
  }
`;

export const GET_FOCUS_PERIOD_RANGES = `
  query GetFocusPeriodRanges {
    focusPeriodRanges { id title startDate endDate }
  }
`;

/** The project picker's list: every project, with what the picker groups and labels by. */
export const GET_FOCUS_PICKER_PROJECTS = `
  query GetFocusPickerProjects {
    projects { ${FOCUS_PROJECT_FIELDS} }
  }
`;

export const CREATE_FOCUS_PERIOD = `
  mutation CreateFocusPeriod($input: FocusPeriodInput!) {
    createFocusPeriod(input: $input) { id }
  }
`;

export const UPDATE_FOCUS_PERIOD = `
  mutation UpdateFocusPeriod($id: ID!, $input: FocusPeriodInput!) {
    updateFocusPeriod(id: $id, input: $input) { id }
  }
`;

export const DELETE_FOCUS_PERIOD = `
  mutation DeleteFocusPeriod($id: ID!) {
    deleteFocusPeriod(id: $id)
  }
`;

/** `answer` is "oriented", "behind" or null (dismissed); `dateKey` is the client's today. */
export const RECORD_FOCUS_LOOKBACK = `
  mutation RecordFocusLookback($id: ID!, $answer: String, $dateKey: String!) {
    recordFocusLookback(id: $id, answer: $answer, dateKey: $dateKey) { id lookbackAnswer lookbackSeenAt }
  }
`;

// ── Reflect ────────────────────────────────────────────────────────────────
// Build plan §6.1. Nothing here ever selects a pre-check answer, the outcome or
// a surfaced-at time: the API has no such field (AC-3). The two offers arrive
// only in the result of the save or move that surfaced them (G11).

const REFLECT_MOMENT_FIELDS = `id position whenText feeling feelingSource need needSource met`;

const REFLECT_ENTRY_FIELDS = `
  id step scene story close createdAt
  moments { ${REFLECT_MOMENT_FIELDS} }
  readings { id position reading camera }
`;

export const GET_REFLECT_HOME = `
  query ReflectHome {
    reflectHome {
      openEntry { id createdAt hasWriting }
      hasPast
      practiceLocale
      reviewStatus
    }
  }
`;

export const GET_REFLECT_ENTRY = `
  query ReflectEntry {
    reflectEntry { ${REFLECT_ENTRY_FIELDS} }
  }
`;

export const GET_REFLECT_CONTENT = `
  query ReflectContent {
    reflectContent {
      locale
      reviewStatus
      prompts {
        story { scenePrompt scenePlaceholder storyPrompt }
        feelings { prompt whenLabel whenPlaceholder feelingLabel needLabel metLabel metOptions { met unmet notSure } }
        reality { prompt readingLabel cameraLabel }
        close { prompt }
        interpretation { offerLine useLabel dismissLabel }
      }
      feelings { id label }
      needs { id label }
      otherLabel
      limits { scene story storySoftLine whenText reading camera ownWord close momentsCap readingsCap }
    }
  }
`;

/** `replacing` closes only that entry (D-14): a double tap can't close the one it just opened. */
export const START_REFLECT_ENTRY = `
  mutation StartReflectEntry($replacing: ID) {
    startReflectEntry(replacing: $replacing) { ${REFLECT_ENTRY_FIELDS} }
  }
`;

export const SAVE_REFLECT_ENTRY = `
  mutation SaveReflectEntry(
    $entryId: ID!
    $scene: String
    $story: String
    $close: String
    $precheckWhen: ReflectPrecheckWhen
    $precheckBefore: ReflectPrecheckBefore
  ) {
    saveReflectEntry(
      entryId: $entryId
      scene: $scene
      story: $story
      close: $close
      precheckWhen: $precheckWhen
      precheckBefore: $precheckBefore
    ) { id step }
  }
`;

export const MOVE_REFLECT_ENTRY = `
  mutation MoveReflectEntry($entryId: ID!, $to: ReflectStep!) {
    moveReflectEntry(entryId: $entryId, to: $to) {
      entry { ${REFLECT_ENTRY_FIELDS} }
      interpretationOffer { word sentence }
    }
  }
`;

/** A save of one moment; the faux-feeling offer, if the feeling surfaced one, comes back in this result. */
export const SAVE_REFLECT_MOMENT = `
  mutation SaveReflectMoment(
    $entryId: ID!
    $position: Int!
    $whenText: String
    $feeling: String
    $feelingSource: ReflectWordSource
    $need: String
    $needSource: ReflectWordSource
    $met: ReflectMet
  ) {
    saveReflectMoment(
      entryId: $entryId
      position: $position
      whenText: $whenText
      feeling: $feeling
      feelingSource: $feelingSource
      need: $need
      needSource: $needSource
      met: $met
    ) {
      moment { ${REFLECT_MOMENT_FIELDS} }
      fauxOffer { position conceptId line feelingHints needHints feelingHintsLabel needHintsLabel dismiss note }
    }
  }
`;

export const SAVE_REFLECT_READING = `
  mutation SaveReflectReading($entryId: ID!, $position: Int!, $reading: String, $camera: String) {
    saveReflectReading(entryId: $entryId, position: $position, reading: $reading, camera: $camera) {
      id position reading camera
    }
  }
`;

export const FINISH_REFLECT_ENTRY = `
  mutation FinishReflectEntry($entryId: ID!) {
    finishReflectEntry(entryId: $entryId) { id step }
  }
`;

/** Sent at most once by the page (the server refuses a second answer). */
export const ANSWER_REFLECT_ENTRY = `
  mutation AnswerReflectEntry($entryId: ID!, $answer: ReflectAfterAnswer!) {
    answerReflectEntry(entryId: $entryId, answer: $answer)
  }
`;

export const STOP_REFLECT_ENTRY = `
  mutation StopReflectEntry($entryId: ID!) {
    stopReflectEntry(entryId: $entryId) { ${REFLECT_ENTRY_FIELDS} }
  }
`;

export const DELETE_REFLECT_ENTRY = `
  mutation DeleteReflectEntry($entryId: ID!) {
    deleteReflectEntry(entryId: $entryId)
  }
`;

// Past entries (B6). Read with `useApi`, so nothing of a past entry is ever in
// Apollo's cache (D-9). A row has no text beyond the server's cut of its first
// writing (AC-46); a past entry has no step and no outcome (AC-48).
export const GET_REFLECT_PAST_ENTRIES = `
  query ReflectPastEntries($before: ID) {
    reflectPastEntries(before: $before) {
      rows { id createdAt firstWriting }
      hasOlder
    }
  }
`;

export const GET_REFLECT_PAST_ENTRY = `
  query ReflectPastEntry($id: ID!) {
    reflectPastEntry(id: $id) {
      id scene story close createdAt
      moments { ${REFLECT_MOMENT_FIELDS} }
      readings { id position reading camera }
    }
  }
`;

// ── Session rhythm, the session screens (build plan §5 SR6) ──────────────
// startSession returns the view; the other five writes return a Boolean, and
// the screen reads rhythmSession again after each one (SR4, call 1).
const RHYTHM_SESSION_FIELDS = `
  id
  dateKey
  step
  lookBackFromKey
  lookBackToKey
  gap { fromKey toKey }
  gapChoice
  lookBackStartedAt
  lookBackFinishedAt
  days {
    dateKey
    items {
      answer
      followUp
      prefilled
      crossed
      action { id title tbd forDate startTimeOfDay }
    }
  }
`;

export const START_SESSION = `
  mutation StartSession($todayKey: String!) {
    startSession(todayKey: $todayKey) { ${RHYTHM_SESSION_FIELDS} }
  }
`;

export const GET_RHYTHM_SESSION = `
  query GetRhythmSession($todayKey: String!) {
    rhythmSession(todayKey: $todayKey) { ${RHYTHM_SESSION_FIELDS} }
  }
`;

export const ANSWER_ITEM = `
  mutation AnswerItem($sessionId: ID!, $actionId: ID!, $dateKey: String!, $answer: RhythmAnswer!, $followUp: RhythmFollowUp, $moveToKey: String, $todayKey: String!) {
    answerItem(sessionId: $sessionId, actionId: $actionId, dateKey: $dateKey, answer: $answer, followUp: $followUp, moveToKey: $moveToKey, todayKey: $todayKey)
  }
`;

export const CONFIRM_CROSSED = `
  mutation ConfirmCrossed($sessionId: ID!) {
    confirmCrossed(sessionId: $sessionId)
  }
`;

export const COMPLETE_LOOK_BACK = `
  mutation CompleteLookBack($sessionId: ID!) {
    completeLookBack(sessionId: $sessionId)
  }
`;

export const SET_DONT_ASK = `
  mutation SetDontAsk($sessionId: ID!, $actionId: ID!, $on: Boolean!, $todayKey: String!) {
    setDontAsk(sessionId: $sessionId, actionId: $actionId, on: $on, todayKey: $todayKey)
  }
`;

export const SET_GAP_CHOICE = `
  mutation SetGapChoice($sessionId: ID!, $choice: GapChoice) {
    setGapChoice(sessionId: $sessionId, choice: $choice)
  }
`;

// ── Session rhythm SR7: the look-ahead, when and where, Finish ────────────
// Lists carry actions and nothing else: no totals (§6.5).

const LOOK_AHEAD_ACTION_FIELDS = `
  id
  title
  startTimeOfDay
  estimatedTimeMinutes
  isGathered
  sourceType
  actionFate
  reviewSetting
  project { id title }
`;

export const GET_RHYTHM_LOOK_AHEAD = `
  query GetRhythmLookAhead($sessionId: ID!, $todayKey: String!) {
    rhythmLookAhead(sessionId: $sessionId, todayKey: $todayKey) {
      sessionId
      nextDateKey
      days {
        dateKey
        items {
          action { ${LOOK_AHEAD_ACTION_FIELDS} }
          crossed
          overlaps
        }
      }
      noDate { ${LOOK_AHEAD_ACTION_FIELDS} }
      fromBefore { ${LOOK_AHEAD_ACTION_FIELDS} }
      fromGap { ${LOOK_AHEAD_ACTION_FIELDS} }
      whenTime
      place
    }
  }
`;

export const SET_NEXT_DATE = `
  mutation SetNextDate($sessionId: ID!, $todayKey: String!, $dateKey: String!) {
    setNextDate(sessionId: $sessionId, todayKey: $todayKey, dateKey: $dateKey)
  }
`;

export const MARK_SHOWN = `
  mutation MarkShown($sessionId: ID!, $block: LookAheadBlock!) {
    markShown(sessionId: $sessionId, block: $block)
  }
`;

export const LET_ALL_GO = `
  mutation LetAllGo($sessionId: ID!, $block: LookAheadBlock!, $actionIds: [ID!]!, $undo: Boolean!) {
    letAllGo(sessionId: $sessionId, block: $block, actionIds: $actionIds, undo: $undo)
  }
`;

// An omitted startTimeOfDay keeps the time; null clears it (SR5 call 10).
export const PLAN_ITEM = `
  mutation PlanItem($sessionId: ID!, $actionId: ID!, $dateKey: String, $startTimeOfDay: String, $todayKey: String!) {
    planItem(sessionId: $sessionId, actionId: $actionId, dateKey: $dateKey, startTimeOfDay: $startTimeOfDay, todayKey: $todayKey)
  }
`;

export const REMOVE_ITEM = `
  mutation RemoveItem($sessionId: ID!, $actionId: ID!, $removed: Boolean!) {
    removeItem(sessionId: $sessionId, actionId: $actionId, removed: $removed)
  }
`;

export const COMPLETE_LOOK_AHEAD = `
  mutation CompleteLookAhead($sessionId: ID!, $todayKey: String!) {
    completeLookAhead(sessionId: $sessionId, todayKey: $todayKey)
  }
`;

// Time and place are saved together: an omitted field clears it (SR5 call 10).
export const SET_WHEN_WHERE = `
  mutation SetWhenWhere($sessionId: ID!, $whenTime: String, $place: String) {
    setWhenWhere(sessionId: $sessionId, whenTime: $whenTime, place: $place)
  }
`;

export const FINISH_SESSION = `
  mutation FinishSession($sessionId: ID!, $todayKey: String!) {
    finishSession(sessionId: $sessionId, todayKey: $todayKey)
  }
`;
