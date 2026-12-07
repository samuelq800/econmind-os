import type { Change } from "@/lib/supabase/season1-world-administration";

type Field = {
  key: string;
  label: string;
  type?: "account" | "team" | "country" | "office" | "datetime" | "text";
  options?: readonly [string, string][];
  optional?: boolean;
};
export type ActionSpec = {
  label: string;
  fields: Field[];
  supreme?: boolean;
  hint?: string;
};
const person: Field = { key: "user", label: "Account", type: "account" };
const team: Field = { key: "team", label: "Team", type: "team" };
const target: Field = {
  key: "target",
  label: "Destination team",
  type: "team",
};
const country: Field = { key: "country", label: "Country", type: "country" };
const office: Field = { key: "office", label: "Office", type: "office" };
const name: Field = { key: "name", label: "Name" };
const value = (label: string, options: [string, string][]): Field => ({
  key: "value",
  label,
  options,
});
const onOff = (label: string, on: string, off: string) =>
  value(label, [
    ["true", on],
    ["false", off],
  ]);

export const actions: Record<string, ActionSpec> = {
  "participant.set": {
    label: "Set participation",
    fields: [
      person,
      value("Season status", [
        ["registered", "Registered or restored"],
        ["suspended", "Suspended"],
        ["withdrawn", "Withdrawn"],
      ]),
    ],
    hint: "Season eligibility is separate from account status and World authorization.",
  },
  "team.create": {
    label: "Create team",
    fields: [name, { ...person, label: "Captain" }],
  },
  "team.update": {
    label: "Edit team",
    fields: [
      team,
      name,
      { key: "description", label: "Description", optional: true },
      { key: "language", label: "Language", optional: true },
      {
        key: "recruitment",
        label: "Recruitment",
        options: [
          ["open", "Open"],
          ["application_required", "Application required"],
          ["invite_only", "Invite only"],
        ],
        optional: true,
      },
      {
        key: "style",
        label: "Team style",
        options: [
          ["competitive", "Competitive"],
          ["balanced", "Balanced"],
          ["learning", "Learning"],
        ],
        optional: true,
      },
    ],
  },
  "team.captain": {
    label: "Change captain",
    fields: [team, { ...person, label: "New captain" }],
  },
  "team.move": {
    label: "Add, remove or transfer member",
    fields: [person, { ...target, optional: true }],
    hint: "Choose a destination to add or transfer the player. Leave it blank to remove them from their current team. Resolve their office nominations first.",
  },
  "team.lock": {
    label: "Change recruitment lock",
    fields: [team, onOff("Recruitment", "Locked", "Unlocked")],
  },
  "team.merge": {
    label: "Merge teams",
    fields: [team, target],
    hint: "The source team is dissolved. Its history is retained. Release its country first and use an unlocked destination with capacity.",
  },
  "team.dissolve": {
    label: "Dissolve team",
    fields: [team],
    hint: "Release its country first. Pending applications and invitations are closed. Existing team history stays available to the service.",
  },
  "team.application": {
    label: "Review application",
    fields: [
      { key: "application", label: "Application reference" },
      value("Decision", [
        ["accepted", "Accept"],
        ["rejected", "Reject"],
      ]),
    ],
  },
  "country.assign": {
    label: "Confirm selected country",
    fields: [
      team,
      country,
      { key: "reference", label: "Owner confirmation reference" },
    ],
    supreme: true,
    hint: "Confirm the captain’s current selection for a locked, eligible team. The protected process handles draws.",
  },
  "country.remove": {
    label: "Release allocated country",
    fields: [team],
    hint: "Unlock the allocation and revoke all office nominations first.",
  },
  "country.lock": {
    label: "Change allocation lock",
    fields: [team, onOff("Allocation", "Locked", "Unlocked")],
    hint: "Unlocking a confirmed allocation requires a Supreme Administrator.",
  },
  "seat.assign": {
    label: "Nominate player",
    fields: [country, office, person],
    hint: "Use an eligible member of the assigned team. A nomination prepares an office for binding.",
  },
  "seat.replace": {
    label: "Replace nominee",
    fields: [country, office, person],
  },
  "seat.transfer": {
    label: "Transfer to another office",
    fields: [
      country,
      office,
      { key: "value", label: "Vacant destination office", type: "office" },
    ],
  },
  "seat.revoke": {
    label: "Revoke nomination",
    fields: [country, office],
    hint: "This removes the OS nomination. Check separately for any formal World runtime authority.",
  },
  "permission.set": {
    label: "Set management access",
    fields: [
      person,
      value("Season role", [
        ["administrator", "World Administrator"],
        ["observer", "World Observer"],
        ["none", "Remove scoped role"],
      ]),
    ],
    supreme: true,
    hint: "Existing platform administrators and Supreme Administrators are managed by platform governance.",
  },
  "tester.set": {
    label: "Change tester eligibility",
    fields: [person, onOff("Pilot access", "Add tester", "Remove tester")],
  },
  "entry.set": {
    label: "Change player entry",
    fields: [
      value("Entry policy", [
        ["open", "Open to eligible testers"],
        ["paused", "Paused"],
      ]),
    ],
    hint: "Opening the entry does not assign an office or start the simulation.",
  },
  "season.set": {
    label: "Update season setting",
    fields: [
      {
        key: "field",
        label: "Setting",
        options: [
          ["name", "Season name"],
          ["lobbyOpensAt", "Lobby opening"],
          ["registrationStartsAt", "Registration opens"],
          ["registrationEndsAt", "Registration closes"],
          ["countryStartsAt", "Country selection opens"],
          ["countryEndsAt", "Country selection closes"],
        ],
      },
      { ...name, label: "Season name", optional: true },
      {
        key: "value",
        label: "Date and time (UTC)",
        type: "datetime",
        optional: true,
      },
    ],
    hint: "Leave an optional window blank to clear it. Lobby opening requires a date.",
  },
};

export const templates: Record<string, string> = {
  Participants: "action,user,value\nparticipant.set,,registered",
  Teams: "action,user,name\nteam.create,,",
  Countries: "action,team,country,reference\ncountry.assign,,,",
  "Office Seats": "action,country,office,user\nseat.assign,,FINANCE,",
};

const errors: Record<string, string> = {
  PREVIEW_STALE:
    "Season records changed. Refresh and preview the changes again.",
  SUPREME_REQUIRED: "A Supreme Administrator must approve this change.",
  INVALID_FIELD_FORMAT: "Check the account, team or date format.",
  INVALID_FIELD_VALUE: "Check the value and try again.",
  DUPLICATE_RECORD: "This change conflicts with an existing record.",
  TEAM_NOT_FOUND: "That team does not exist in this season.",
  ACCOUNT_NOT_FOUND: "That account could not be found.",
  ACCOUNT_NOT_ACTIVE:
    "Activate the platform account before registering this participant.",
  PLAYER_INELIGIBLE: "The account is not eligible for Season 1.",
  TEAM_FROZEN: "This team’s roster cannot be modified.",
  TEAM_LOCKED:
    "Unlock the destination team’s recruitment before adding a member.",
  MERGE_TARGET_LOCKED: "Unlock the destination team before merging.",
  TEAM_CAPACITY_EXCEEDED: "The destination team has no room for these players.",
  ALREADY_ON_TEAM: "This player is already a member of a Season 1 team.",
  SELECT_NEW_CAPTAIN_FIRST:
    "Appoint another captain before moving this player.",
  DESTINATION_SEAT_OCCUPIED: "The destination office already has a nominee.",
  REVOKE_NOMINATION_FIRST:
    "Revoke the existing office nomination before making this change.",
  REVOKE_NOMINATIONS_FIRST:
    "Revoke the team’s office nominations before changing its country.",
  RELEASE_COUNTRY_FIRST: "Release the existing country allocation first.",
  UNLOCK_ALLOCATION_FIRST: "Unlock the country allocation before changing it.",
  COUNTRY_ALREADY_HELD:
    "That country is already reserved or allocated to another team.",
  COUNTRY_UNKNOWN: "Select a country from the official registry.",
  CONFIRMATION_REFERENCE_REQUIRED: "Enter the owner’s confirmation reference.",
  CONFIRMED_PREFERENCE_REQUIRED:
    "This assignment must match the current selection of a locked team with at least three eligible members.",
  NOMINEE_MUST_BE_ELIGIBLE_TEAM_MEMBER:
    "Select an eligible member of the country’s assigned team.",
  TEAM_NOT_ELIGIBLE:
    "Check the team’s captain, membership and capacity before confirming its country.",
  ALLOCATE_COUNTRY_FIRST:
    "Allocate this country to a team before appointing an office.",
  PROTECTED_PLATFORM_ROLE:
    "This account’s authority is managed through platform governance.",
  INVALID_WINDOW: "The opening date must precede the closing date.",
  RUNTIME_REVOCATION_REQUIRED:
    "A formal release is on record. Coordinate with World before changing these relationships.",
};

export function explainActionError(code: string) {
  return (
    errors[code] ??
    "The server rejected this change. Check the selected records and try again."
  );
}

export function describeChange(change: Pick<Change, "action">) {
  return actions[change.action]?.label ?? "Unsupported change";
}
