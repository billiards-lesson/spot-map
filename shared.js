(function (global) {
  'use strict';

  const LOCAL_KEY = 'spotmap_local_spots_v1';
  const CFG_OVERRIDE_KEY = 'spotmap_fb_override_v1';

  function getConfig() {
    const base = global.APP_CONFIG || {};
    let fb = base.firebase || {};
    try {
      const saved = localStorage.getItem(CFG_OVERRIDE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.apiKey && parsed.projectId) fb = parsed;
      }
    } catch (_) {}
    return {
      appName: base.appName || '마이 스팟 지도',
      shortName: base.shortName || '스팟지도',
      kakaoJsKey: base.kakaoJsKey || '',
      adminPin: base.adminPin ?? '0000',
      firebase: fb
    };
  }

  function escHtml(s) {
    return String(s ?? '').replace(/[&<>"]/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;'
    }[c]));
  }

  function haversineMeters(a, b) {
    const R = 6371000;
    const toRad = Math.PI / 180;
    const dLat = (b[0] - a[0]) * toRad;
    const dLon = (b[1] - a[1]) * toRad;
    const la1 = a[0] * toRad;
    const la2 = b[0] * toRad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function formatDistance(m) {
    if (!Number.isFinite(m)) return '';
    if (m < 1000) return Math.round(m) + 'm';
    return (m / 1000).toFixed(1) + 'km';
  }

  // ---- 카카오 SDK + OpenStreetMap Nominatim 자동 폴백 ----
  let kakaoReady = false;
  let kakaoLoadPromise = null;

  function loadKakao() {
    if (kakaoLoadPromise) return kakaoLoadPromise;
    const key = getConfig().kakaoJsKey;
    kakaoLoadPromise = new Promise((resolve) => {
      if (!key || key.startsWith('여기에')) {
        resolve(false);
        return;
      }
      if (global.kakao && global.kakao.maps && global.kakao.maps.services) {
        kakaoReady = true;
        resolve(true);
        return;
      }
      const s = document.createElement('script');
      s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&libraries=services&autoload=false`;
      s.onload = () => {
        try {
          global.kakao.maps.load(() => {
            kakaoReady = !!(global.kakao && global.kakao.maps && global.kakao.maps.services);
            resolve(kakaoReady);
          });
        } catch (_) {
          resolve(false);
        }
      };
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
    return kakaoLoadPromise;
  }

  function kakaoKeyword(q, userLoc) {
    return new Promise((resolve) => {
      if (!kakaoReady) return resolve(null);
      try {
        const ps = new global.kakao.maps.services.Places();
        const OK = global.kakao.maps.services.Status.OK;
        const opt = userLoc
          ? {
              location: new global.kakao.maps.LatLng(userLoc[0], userLoc[1]),
              sort: global.kakao.maps.services.SortBy.DISTANCE
            }
          : {};
        ps.keywordSearch(q, (data, status) => {
          if (status === OK && data && data.length) {
            resolve(
              data.map((d) => ({
                name: d.place_name,
                address: d.road_address_name || d.address_name || '',
                lat: parseFloat(d.y),
                lng: parseFloat(d.x)
              }))
            );
          } else {
            resolve(null);
          }
        }, opt);
      } catch (_) {
        resolve(null);
      }
    });
  }

  function kakaoAddress(q) {
    return new Promise((resolve) => {
      if (!kakaoReady) return resolve(null);
      try {
        const gc = new global.kakao.maps.services.Geocoder();
        const OK = global.kakao.maps.services.Status.OK;
        gc.addressSearch(q, (data, status) => {
          if (status === OK && data && data.length) {
            resolve(
              data.map((d) => ({
                name: d.road_address?.building_name || d.address_name,
                address: d.road_address?.address_name || d.address_name || q,
                lat: parseFloat(d.y),
                lng: parseFloat(d.x)
              }))
            );
          } else {
            resolve(null);
          }
        });
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function nominatimSearch(q, limit = 6) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=ko&countrycodes=kr&limit=${limit}&q=${encodeURIComponent(q)}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      if (!Array.isArray(data) || !data.length) return null;
      return data.map((d) => ({
        name: d.name || (d.display_name ? d.display_name.split(',')[0].trim() : q),
        address: d.display_name || q,
        lat: parseFloat(d.lat),
        lng: parseFloat(d.lon)
      }));
    } catch (_) {
      return null;
    }
  }

  function cleanKoreanAddress(addr) {
    return String(addr || '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\b\d+\s*층.*$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function searchPlace(q, userLoc) {
    await loadKakao();
    const k = await kakaoKeyword(q, userLoc);
    if (k && k.length) return k;
    const a = await kakaoAddress(q);
    if (a && a.length) return a;
    return await nominatimSearch(q, 6);
  }

  async function geocodeAddress(rawAddr) {
    await loadKakao();
    const q = String(rawAddr || '').trim();
    if (!q) return null;

    const candidates = [q];
    const cleaned = cleanKoreanAddress(q);
    if (cleaned && cleaned !== q) candidates.push(cleaned);

    for (const c of candidates) {
      const a = await kakaoAddress(c);
      if (a && a.length) return a[0];
      const k = await kakaoKeyword(c, null);
      if (k && k.length) return k[0];
    }

    for (const c of candidates) {
      const n = await nominatimSearch(c, 1);
      if (n && n.length) return n[0];
    }
    return null;
  }

  // ---- 공용 데이터 저장소 (Firebase Firestore + 로컬 폴백) ----
  const SpotStore = {
    mode: 'local', // 'firebase' | 'local'
    spots: [],
    listeners: new Set(),
    _fb: null,
    _unsub: null,
    _readyPromise: null,

    init() {
      if (this._readyPromise) return this._readyPromise;
      this._readyPromise = this._bootstrap();
      return this._readyPromise;
    },

    async _bootstrap() {
      const cfg = getConfig().firebase;
      if (cfg && cfg.apiKey && cfg.projectId) {
        try {
          const [appMod, fsMod] = await Promise.all([
            import('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js'),
            import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js')
          ]);
          const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(cfg);
          const db = fsMod.getFirestore(app);
          this._fb = { db, fsMod };
          this.mode = 'firebase';

          const colRef = fsMod.collection(db, 'spots');
          const q = fsMod.query(colRef, fsMod.orderBy('createdAt', 'desc'));
          await new Promise((resolve) => {
            let first = true;
            this._unsub = fsMod.onSnapshot(
              q,
              (snap) => {
                this.spots = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
                this._emit();
                if (first) {
                  first = false;
                  resolve();
                }
              },
              (err) => {
                console.error('Firestore snapshot error:', err);
                if (first) {
                  first = false;
                  resolve();
                }
              }
            );
          });
          return this.mode;
        } catch (err) {
          console.warn('Firebase init failed, falling back to local mode:', err);
        }
      }

      this.mode = 'local';
      await this._loadLocal();
      return this.mode;
    },

    async _loadLocal() {
      try {
        const raw = localStorage.getItem(LOCAL_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.spots = parsed;
            this._emit();
            return;
          }
        }
      } catch (_) {}

      try {
        const res = await fetch('./spots.json', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            this.spots = data;
            localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
          }
        }
      } catch (_) {}
      this._emit();
    },

    _saveLocal() {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(this.spots));
      this._emit();
    },

    _emit() {
      const meta = { mode: this.mode, count: this.spots.length };
      this.listeners.forEach((fn) => {
        try {
          fn(this.spots, meta);
        } catch (e) {
          console.error(e);
        }
      });
    },

    subscribe(fn) {
      this.listeners.add(fn);
      if (this._readyPromise) {
        fn(this.spots, { mode: this.mode, count: this.spots.length });
      }
      return () => this.listeners.delete(fn);
    },

    _normalizeSpot(item) {
      const now = Date.now();
      return {
        title: String(item.title || '').trim().slice(0, 120) || '이름 없음',
        address: String(item.address || '').trim().slice(0, 300),
        memo: String(item.memo || '').trim().slice(0, 10000),
        lat: Number(item.lat),
        lng: Number(item.lng),
        category: String(item.category || '').trim().slice(0, 50),
        createdAt: Number(item.createdAt) || now,
        updatedAt: now
      };
    },

    async addSpot(item) {
      const docData = this._normalizeSpot(item);
      if (this.mode === 'firebase' && this._fb) {
        const { db, fsMod } = this._fb;
        const ref = await fsMod.addDoc(fsMod.collection(db, 'spots'), docData);
        return ref.id;
      }
      const id = 'sp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      this.spots = [{ id, ...docData }, ...this.spots];
      this._saveLocal();
      return id;
    },

    async updateSpot(id, patch) {
      const clean = {};
      if (patch.title !== undefined) clean.title = String(patch.title).trim().slice(0, 120) || '이름 없음';
      if (patch.address !== undefined) clean.address = String(patch.address).trim().slice(0, 300);
      if (patch.memo !== undefined) clean.memo = String(patch.memo).trim().slice(0, 10000);
      if (patch.category !== undefined) clean.category = String(patch.category).trim().slice(0, 50);
      if (patch.lat !== undefined) clean.lat = Number(patch.lat);
      if (patch.lng !== undefined) clean.lng = Number(patch.lng);
      clean.updatedAt = Date.now();

      if (this.mode === 'firebase' && this._fb) {
        const { db, fsMod } = this._fb;
        await fsMod.updateDoc(fsMod.doc(db, 'spots', id), clean);
        return;
      }
      this.spots = this.spots.map((s) => (s.id === id ? { ...s, ...clean } : s));
      this._saveLocal();
    },

    async deleteSpot(id) {
      if (this.mode === 'firebase' && this._fb) {
        const { db, fsMod } = this._fb;
        await fsMod.deleteDoc(fsMod.doc(db, 'spots', id));
        return;
      }
      this.spots = this.spots.filter((s) => s.id !== id);
      this._saveLocal();
    },

    async saveBatch(items, replaceAll = false) {
      const normalized = items
        .filter((it) => Number.isFinite(Number(it.lat)) && Number.isFinite(Number(it.lng)))
        .map((it, idx) => ({
          ...this._normalizeSpot(it),
          createdAt: Date.now() - idx
        }));

      if (this.mode === 'firebase' && this._fb) {
        const { db, fsMod } = this._fb;
        const colRef = fsMod.collection(db, 'spots');

        if (replaceAll) {
          const existing = await fsMod.getDocs(colRef);
          const docs = existing.docs;
          for (let i = 0; i < docs.length; i += 400) {
            const batch = fsMod.writeBatch(db);
            docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        }

        for (let i = 0; i < normalized.length; i += 400) {
          const batch = fsMod.writeBatch(db);
          normalized.slice(i, i + 400).forEach((row) => {
            const ref = fsMod.doc(colRef);
            batch.set(ref, row);
          });
          await batch.commit();
        }
        return normalized.length;
      }

      const withIds = normalized.map((row, idx) => ({
        id: 'sp-' + Date.now() + '-' + idx + '-' + Math.random().toString(36).slice(2, 5),
        ...row
      }));
      this.spots = replaceAll ? withIds : [...withIds, ...this.spots];
      this._saveLocal();
      return withIds.length;
    },

    saveFirebaseOverride(cfg) {
      localStorage.setItem(CFG_OVERRIDE_KEY, JSON.stringify(cfg));
    },

    clearFirebaseOverride() {
      localStorage.removeItem(CFG_OVERRIDE_KEY);
    }
  };

  global.SpotShared = {
    getConfig,
    escHtml,
    haversineMeters,
    formatDistance,
    loadKakao,
    searchPlace,
    geocodeAddress,
    SpotStore
  };
})(window);
