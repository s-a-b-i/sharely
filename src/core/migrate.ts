/**
 * One-time move of saved data from the product's old name (Sharely) to Hopdrop: device code, saved devices,
 * settings, history and theme keep working after the rename. Runs before the engine starts; old keys are removed.
 */
export function migrateStorage(storage: Storage = localStorage) {
  try {
    const old: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith('sharely:')) old.push(k);
    }
    for (const k of old) {
      const next = `hopdrop:${k.slice('sharely:'.length)}`;
      if (storage.getItem(next) === null) storage.setItem(next, storage.getItem(k) ?? '');
      storage.removeItem(k);
    }
  } catch {
    /* storage unavailable: nothing to move */
  }
}
