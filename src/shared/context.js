import { AsyncLocalStorage } from "node:async_hooks";

const storage = new AsyncLocalStorage();

export function runWithContext(context, callback) {
  return storage.run(context, callback);
}

export function getContext() {
  return storage.getStore();
}

export function getLogger() {
  return storage.getStore()?.logger;
}

export function setContextUser(user) {
  storage.getStore().user = user;
}

export function getUser() {
  return storage.getStore().user;
}
