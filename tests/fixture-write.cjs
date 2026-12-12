// Intentional corruption and historical states must stay outside the app API.
module.exports = () => {
  window.putFixture = async (name, row) => {
    const db = await (await import("/js/db.js")).openDB();
    if (!db.name.endsWith("TEST")) throw Error("TEST database required");
    return new Promise((resolve, reject) => {
      const tx = db.transaction(name, "readwrite");
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve();
      tx.objectStore(name).put(row);
    });
  };
};
