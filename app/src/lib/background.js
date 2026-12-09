// Every ~15 minutes Android lets the app check for changes: new bookings and cancellations reach the phone
// (and show as notifications) even when the app is closed — as soon as there is internet.
import * as TaskManager from "expo-task-manager";
import * as BackgroundTask from "expo-background-task";
import { syncAll } from "./sync";

const TASK = "navbat-sync";
TaskManager.defineTask(TASK, async () => {
  try { const r = await syncAll({ background: true }); return r.ok ? BackgroundTask.BackgroundTaskResult.Success : BackgroundTask.BackgroundTaskResult.Failed; }
  catch { return BackgroundTask.BackgroundTaskResult.Failed; }
});
export async function registerBackground() {
  try {
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (!(await TaskManager.isTaskRegisteredAsync(TASK))) await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 });
  } catch {}
}
