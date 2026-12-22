export function actionStatusByGoal(items) {
  const summaries = new Map(
    items.filter(item => item.type === 'goal').map(goal => [
      goal.id, { active: 0, done: 0, notDone: 0, total: 0 }
    ])
  );

  for (const action of items) {
    if (action.type !== 'action') continue;
    const summary = summaries.get(action.parentId);
    if (!summary) continue;
    const entries = action.recurrence ? action.occurrences : [action];
    for (const entry of entries) {
      if (entry.completed) summary.done += 1;
      else if (entry.skipped) summary.notDone += 1;
      else summary.active += 1;
      summary.total += 1;
    }
  }
  return summaries;
}
