import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

let activeUnsubscribe = null;
let isConnected = false;

function getDocRef(cloudCfg) {
  const appName = `autoprime_${cloudCfg.workspaceId || 'default'}`;
  const existing = getApps().find(a => a.name === appName);
  const app = existing || initializeApp({
    apiKey: cloudCfg.apiKey,
    authDomain: cloudCfg.authDomain || `${cloudCfg.projectId}.firebaseapp.com`,
    projectId: cloudCfg.projectId,
    appId: cloudCfg.appId
  }, appName);
  const db = getFirestore(app);
  return doc(db, 'autoprime_workspaces', cloudCfg.workspaceId || 'autoprime_unidade_01');
}

export function getCloudStatus() {
  return isConnected;
}

export function disconnectCloudSync() {
  if (typeof activeUnsubscribe === 'function') {
    activeUnsubscribe();
    activeUnsubscribe = null;
  }
  isConnected = false;
}

export async function connectCloudSync(cloudCfg, onSnapshotCallback) {
  disconnectCloudSync();
  const ref = getDocRef(cloudCfg);
  const initialSnap = await getDoc(ref);
  isConnected = true;
  if (initialSnap.exists() && typeof onSnapshotCallback === 'function') {
    onSnapshotCallback(initialSnap.data());
  }
  activeUnsubscribe = onSnapshot(ref, (snap) => {
    if (snap.exists() && typeof onSnapshotCallback === 'function') {
      onSnapshotCallback(snap.data());
    }
  });
}

export async function pushLocalStateToCloud(cloudCfg, payload) {
  const ref = getDocRef(cloudCfg);
  await setDoc(ref, {
    ...payload,
    updatedAt: new Date().toISOString()
  }, { merge: true });
}

export async function pullCloudStateOnce(cloudCfg) {
  const ref = getDocRef(cloudCfg);
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : null;
}
