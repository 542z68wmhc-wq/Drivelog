(() => {
    const databaseName = "drivelog-local";
    const databaseVersion = 2;
    let databasePromise;

    function requestResult(request) {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error("IndexedDB-Anfrage fehlgeschlagen."));
        });
    }

    function openDatabase() {
        if (databasePromise) return databasePromise;

        databasePromise = new Promise((resolve, reject) => {
            let settled = false;
            const timeoutId = window.setTimeout(() => {
                if (settled) return;
                settled = true;
                reject(new Error("IndexedDB wurde nicht innerhalb von 15 Sekunden geöffnet. Schließe andere DriveLog-Tabs und lade die Seite erneut."));
            }, 15000);
            const request = indexedDB.open(databaseName, databaseVersion);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains("vehicleBooks")) {
                    db.createObjectStore("vehicleBooks", { keyPath: "id" });
                }
                if (!db.objectStoreNames.contains("trips")) {
                    const trips = db.createObjectStore("trips", { keyPath: "id" });
                    trips.createIndex("vehicleBookId", "vehicleBookId", { unique: false });
                    trips.createIndex("date", "date", { unique: false });
                }
                if (!db.objectStoreNames.contains("geocodeCache")) {
                    db.createObjectStore("geocodeCache", { keyPath: "key" });
                }
            };
            request.onsuccess = () => {
                if (settled) {
                    request.result.close();
                    return;
                }
                settled = true;
                window.clearTimeout(timeoutId);
                const db = request.result;
                db.onversionchange = () => {
                    db.close();
                    databasePromise = undefined;
                };
                const transaction = db.transaction("vehicleBooks", "readwrite");
                const store = transaction.objectStore("vehicleBooks");
                transaction.oncomplete = () => resolve(db);
                transaction.onerror = () => reject(transaction.error || new Error("IndexedDB konnte nicht initialisiert werden."));
                transaction.onabort = () => reject(transaction.error || new Error("IndexedDB-Initialisierung wurde abgebrochen."));
                const countRequest = store.count();
                countRequest.onsuccess = () => {
                    if (countRequest.result === 0) {
                        store.put({ id: 1, name: "Fahrtenbuch 1", color: "#315c4d" });
                        store.put({ id: 2, name: "Fahrtenbuch 2", color: "#c97845" });
                    }
                };
                countRequest.onerror = () => {
                    reject(countRequest.error || new Error("Die Fahrtenbücher konnten nicht initialisiert werden."));
                    transaction.abort();
                };
            };
            request.onerror = () => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timeoutId);
                reject(request.error || new Error("IndexedDB ist nicht verfügbar."));
            };
            request.onblocked = () => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timeoutId);
                reject(new Error("IndexedDB wird noch in einem anderen Tab aktualisiert. Bitte schließe andere DriveLog-Tabs und versuche es erneut."));
            };
        }).catch(error => {
            databasePromise = undefined;
            throw error;
        });

        return databasePromise;
    }

    async function runTransaction(storeName, mode, action) {
        const db = await openDatabase();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(storeName, mode);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error || new Error("IndexedDB-Änderung fehlgeschlagen."));
            transaction.onabort = () => reject(transaction.error || new Error("IndexedDB-Änderung wurde abgebrochen."));
            try {
                action(transaction.objectStore(storeName));
            } catch (error) {
                transaction.abort();
                reject(error);
            }
        });
    }

    window.driveLogDb = {
        getVehicleBooks: async () => {
            const db = await openDatabase();
            return requestResult(db.transaction("vehicleBooks", "readonly").objectStore("vehicleBooks").getAll());
        },
        saveVehicleBook: book => runTransaction("vehicleBooks", "readwrite", store => store.put(book)),
        getTrips: async vehicleBookId => {
            const db = await openDatabase();
            const store = db.transaction("trips", "readonly").objectStore("trips");
            const trips = vehicleBookId == null
                ? await requestResult(store.getAll())
                : await requestResult(store.index("vehicleBookId").getAll(Number(vehicleBookId)));
            return trips.sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime());
        },
        saveTrip: trip => runTransaction("trips", "readwrite", store => store.put({ ...trip, isInProgress: false })),
        deleteTrip: tripId => runTransaction("trips", "readwrite", store => store.delete(tripId)),
        getRunningTrip: async vehicleBookId => {
            const db = await openDatabase();
            const store = db.transaction("trips", "readonly").objectStore("trips");
            const trips = await requestResult(store.index("vehicleBookId").getAll(Number(vehicleBookId)));
            return trips.find(trip => trip.isInProgress) || null;
        },
        saveRunningTrip: async trip => {
            const db = await openDatabase();
            return new Promise((resolve, reject) => {
                const transaction = db.transaction("trips", "readwrite");
                const store = transaction.objectStore("trips");
                let failure;
                transaction.oncomplete = () => resolve();
                transaction.onerror = () => reject(failure || transaction.error || new Error("Die laufende Fahrt konnte nicht gespeichert werden."));
                transaction.onabort = () => reject(failure || transaction.error || new Error("Die laufende Fahrt konnte nicht gespeichert werden."));
                const request = store.index("vehicleBookId").getAll(Number(trip.vehicleBookId));
                request.onsuccess = () => {
                    const otherActiveTrip = request.result.find(existing => existing.isInProgress && existing.id !== trip.id);
                    if (otherActiveTrip) {
                        failure = new Error("Für dieses Fahrtenbuch läuft bereits eine Fahrt.");
                        transaction.abort();
                        return;
                    }
                    store.put({ ...trip, isInProgress: true });
                };
                request.onerror = () => {
                    failure = request.error || new Error("Aktive Fahrt konnte nicht geprüft werden.");
                    transaction.abort();
                };
            });
        },
        completeRunningTrip: async trip => {
            const db = await openDatabase();
            return new Promise((resolve, reject) => {
                const transaction = db.transaction("trips", "readwrite");
                const store = transaction.objectStore("trips");
                let failure;
                transaction.oncomplete = () => resolve();
                transaction.onerror = () => reject(failure || transaction.error || new Error("Die Fahrt konnte nicht abgeschlossen werden."));
                transaction.onabort = () => reject(failure || transaction.error || new Error("Die Fahrt konnte nicht abgeschlossen werden."));
                const request = store.get(trip.id);
                request.onsuccess = () => {
                    if (!request.result || !request.result.isInProgress || request.result.vehicleBookId !== trip.vehicleBookId) {
                        failure = new Error("Die laufende Fahrt wurde nicht gefunden oder bereits abgeschlossen.");
                        transaction.abort();
                        return;
                    }
                    store.put({ ...trip, isInProgress: false });
                };
                request.onerror = () => {
                    failure = request.error || new Error("Laufende Fahrt konnte nicht geladen werden.");
                    transaction.abort();
                };
            });
        },
        getCachedAddress: async key => {
            const db = await openDatabase();
            const entry = await requestResult(db.transaction("geocodeCache", "readonly").objectStore("geocodeCache").get(key));
            return entry?.address || null;
        },
        saveCachedAddress: (key, address) => runTransaction("geocodeCache", "readwrite", store => store.put({ key, address })),
        getSetting: key => {
            const value = localStorage.getItem(`drivelog.${key}`);
            if (key === "theme" && value) document.documentElement.dataset.theme = value;
            return value;
        },
        saveSetting: (key, value) => {
            localStorage.setItem(`drivelog.${key}`, value);
            if (key === "theme") document.documentElement.dataset.theme = value;
        },
        applyTheme: theme => { document.documentElement.dataset.theme = theme; },
        requestPersistentStorage: async () => {
            if (!navigator.storage || !navigator.storage.persist) return false;
            return navigator.storage.persist();
        }
    };
})();
