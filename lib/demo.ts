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
  return [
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
