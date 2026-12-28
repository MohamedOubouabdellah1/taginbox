import { blank, day, plus, type Settings, type Task } from "./planner";
export function examples(p: Settings) {
  const today = day(p.zone);
  function example(
    rank: number,
    title: string,
    tag: Task["tag"],
    priority: Task["priority"],
    placement: Task["placement"],
    due: number | null,
    extra: Partial<Task> = {},
  ): Task {
    return {
      ...blank(p, rank),
      version: 1,
      title,
      tag,
      priority,
      placement,
      due: due === null ? null : plus(today, due),
      ...extra,
    };
  }
  const activity = [
    [
      "review",
      "Simplify route matching",
      "Can you check the fallback for empty paths?",
      3,
    ],
    [
      "changes",
      "Cache map tiles offline",
      "Please cover expired tiles in the integration test.",
      1,
    ],
    [
      "mention",
      "Incorrect distance after switching units",
      "Can you reproduce this on a short route?",
      0,
    ],
    [
      "approved",
      "Add elevation profiles",
      "Looks good. Thanks for the extra test!",
      0,
    ],
    [
      "other",
      "Support high contrast map styles",
      "Which palette should we use?",
      0,
    ],
    [
      "assignment",
      "Polish the trail details panel",
      "Check the small screen layout.",
      2,
    ],
    [
      "mention",
      "Prepare the route export walkthrough",
      "Please add a short example.",
      0,
    ],
  ] as const;
  return [
    ...activity.map(([kind, title, summary, age], i) => {
      const gh = i < 5;
      const reason = kind === "other" ? "mention" : kind;
      const taggedAt = age
        ? new Date(Date.now() - age * 86400000).toISOString()
        : new Date().toISOString();
      return example(20 + i, title, "work", "normal", "week", null, {
        source: gh ? "github" : "clickup",
        external_id: gh ? "atlas/maps#" + (248 + i) : "sample" + i,
        origin: {
          title,
          priority: "normal",
          due: null,
          place: gh ? "atlas/maps" : "Studio",
          status: gh ? "open" : "In progress",
          pr: i !== 2,
          closed: false,
          reason,
          actor: ["nova", "river", "sky"][i % 3],
          url: "https://example.org/activity/" + i,
          summary,
          taggedAt,
        },
      });
    }),
    example(1, "Review the onboarding flow", "design", "high", "today", 0),
    example(
      2,
      "Prepare notes for the sprint planning",
      "work",
      "urgent",
      "today",
      -1,
      { anchor: plus(today, -1) },
    ),
    example(3, "Book a dentist appointment", "personal", "normal", "today", 0),
    example(
      4,
      "Finish the TypeScript course",
      "learning",
      "low",
      "today",
      null,
    ),
    example(5, "Share the weekly project update", "work", "high", "today", 0),
    example(6, "Organize design files", "design", "normal", "today", 0, {
      completed: new Date().toISOString(),
    }),
    example(7, "Update the project roadmap", "work", "high", "week", 2),
    example(8, "Pick up groceries", "personal", "normal", "week", null),
    example(9, "Sketch the new dashboard", "design", "normal", "week", null),
    example(10, "Read about accessibility", "learning", "low", "later", 12),
    example(11, "Renew library card", "personal", "normal", "later", null),
    example(12, "Follow up with the team", "work", "normal", "today", null, {
      wake: new Date(Date.now() + 86400000).toISOString(),
    }),
  ];
}

export function demoBoard(p: Settings): import("./inbox").Board {
  const lists = ["Sprint V2-8", "Sprint V2-7", "Release 03"].map((name, i) => ({
    id: "example" + i,
    name,
    group: i === 2 ? "Studio / Sprints" : "Atlas / Delivery",
    date: 0,
    statuses:
      i === 2 ? ["queued", "done"] : ["ready for dev", "in progress", "done"],
  }));
  return {
    lists,
    tasks: [
      "Add keyboard navigation to the map",
      "Remember the last zoom level",
      "Label offline routes",
      "Export a trail as SVG",
      "Improve focus rings",
      "Test offline mode",
      "Update map legend",
      "Draw new trail markers",
    ].map((title, i) => ({
      id: "demo" + i,
      title,
      url: "https://example.org/t/" + i,
      sprint: lists[i < 6 ? 0 : i - 5].name,
      status: i === 7 ? "queued" : i === 5 ? "in progress" : "Ready for dev",
      color: i === 5 ? "#db9234" : "#259e81",
      priority: i === 0 ? "high" : "normal",
      people: i === 3 ? [] : [i === 4 ? "River" : "Alex"],
      mine: i !== 3 && i !== 4,
      due: i === 1 ? null : plus(day(p.zone), i + 1),
      closed: false,
      tags: ["maps"],
      estimate: i + 2 + " pts",
      updated: Date.now() - i * 3600000,
      parent: i === 2 ? "Offline maps" : undefined,
    })),
  };
}
