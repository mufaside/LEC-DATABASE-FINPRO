const DATABASE_NAME = "house-of-sekar-demo-attachments";
const STORE_NAME = "complaint-files";
const attachmentUrls = new Map();
let databasePromise;

function openDatabase() {
  if (!window.indexedDB) throw new Error("Browser ini tidak mendukung penyimpanan lampiran demo.");
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error || new Error("Gagal membuka penyimpanan lampiran demo."));
    request.onblocked = () => reject(new Error("Penyimpanan lampiran demo sedang digunakan tab lain."));
  }).catch((error) => {
    databasePromise = undefined;
    throw error;
  });

  return databasePromise;
}

export async function saveDemoAttachment(id, file) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put({ blob: file, name: file.name, type: file.type }, id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Gagal menyimpan lampiran demo."));
    transaction.onabort = () => reject(transaction.error || new Error("Penyimpanan lampiran demo dibatalkan."));
  });
}

export async function getDemoAttachmentUrl(id) {
  const cachedUrl = attachmentUrls.get(id);
  if (cachedUrl) return cachedUrl;

  const database = await openDatabase();
  const record = await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Gagal membaca lampiran demo."));
  });
  if (!record?.blob) throw new Error("Lampiran demo tidak ditemukan di penyimpanan browser.");

  const url = URL.createObjectURL(record.blob);
  attachmentUrls.set(id, url);
  return url;
}

export async function removeDemoAttachment(id) {
  const cachedUrl = attachmentUrls.get(id);
  if (cachedUrl) {
    URL.revokeObjectURL(cachedUrl);
    attachmentUrls.delete(id);
  }

  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Gagal menghapus lampiran demo."));
    transaction.onabort = () => reject(transaction.error || new Error("Penghapusan lampiran demo dibatalkan."));
  });
}
