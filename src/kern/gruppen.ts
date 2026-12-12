/** Arbeitet eine Liste ab, höchstens `groesse` Einträge gleichzeitig. */
export async function inGruppen<T>(liste: readonly T[], groesse: number, arbeit: (t: T) => Promise<void>): Promise<void> {
  let naechster = 0;
  const arbeiter = async () => {
    while (naechster < liste.length) await arbeit(liste[naechster++]);
  };
  await Promise.all(Array.from({ length: Math.min(groesse, liste.length) }, arbeiter));
}
