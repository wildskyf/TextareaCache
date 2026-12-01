var ta_database = {
    VERSION: '10',
    data: null,

    // Settings live in storage.sync so they follow the browser account
    // (Firefox Sync / Chrome sync). Cached texts stay in storage.local:
    // storage.sync is limited (100KB total, 8KB per item) and the cache is
    // private content that should not leave the device.
    SYNC_KEYS: ['setting', 'exceptions'],

    _resetData: {
        version: '10',
        setting: {
            popupType: 'tab',
            skipConfirmPaste: false,
            onlyCacheFocusElement: false,
            showContextMenu: true,
            intervalToSave: 2000,
            shouldAutoClear: false,
            autoClear_day: 0,
            autoClear_hour: 0,
            autoClear_min: 0
        },
        exceptions: [
            "docs.google.com/spreadsheets",
            "slack.com",
            "messenger.com"
        ]
    },

    getAll() {
        return local.get()
    },

    _clone: obj => JSON.parse(JSON.stringify(obj)),

    _syncGet: () => {
        const me = ta_database
        if (!sync || typeof sync.get != 'function') return Promise.resolve({})
        return sync.get(me.SYNC_KEYS)
            .then(data => data || {})
            .catch(e => {
                catchErr(e)
                return {}
            })
    },

    // last value written to (or read from) the account, per key. storage.sync
    // has a write quota, so only send what actually changed.
    _lastSync: {},
    _syncSet: data => {
        if (!sync || typeof sync.set != 'function') return Promise.resolve()
        const me = ta_database
        const diff = {}
        for (const k in data) {
            const s = JSON.stringify(data[k])
            if (me._lastSync[k] === s) continue
            me._lastSync[k] = s
            diff[k] = data[k]
        }
        if (Object.keys(diff).length == 0) return Promise.resolve()
        return sync.set(diff).catch(e => {
            // forget it, so a later change retries this key
            for (const k in diff) delete me._lastSync[k]
            catchErr(e)
        })
    },

    // the part of data that is safe (and small enough) to sync
    _syncPayload: () => {
        const me = ta_database
        const payload = {}
        for (const k of me.SYNC_KEYS) {
            if (me.data && k in me.data) payload[k] = me.data[k]
        }
        return payload
    },

    loading: true,
    loadingPromise: null,
    configLoad: () => {
        const me = ta_database
        return me.loadingPromise = (async () => {
            let data = null
            if (browserHas('localStorage')) {
                try {
                    data = JSON.parse(localStorage.getItem('config'))
                }
                catch (e) {
                    catchErr(e)
                }
            }
            if (!data) {
                const k = 'setting exceptions version'.split(' ')
                const stored = await local.get(k)
                if (k[0] in stored) data = stored
                else data = me._clone(me._resetData)
            }

            // settings from the account win, they may have been changed on
            // another device
            const synced = await me._syncGet()
            const fromSync = me.SYNC_KEYS.filter(k => k in synced)
            fromSync.forEach(k => {
                data[k] = synced[k]
                me._lastSync[k] = JSON.stringify(synced[k])
            })
            me.data = data
            me.loading = false

            // nothing of ours on the account yet, publish what we have
            const publish = {}
            for (const k of me.SYNC_KEYS) {
                if (fromSync.includes(k)) continue
                if (k in data) publish[k] = data[k]
            }
            await me._syncSet(publish)
        })()
    },
    configSave() {
        var data = JSON.stringify(this.data)
        if (browserHas('localStorage')) localStorage.setItem('config', data)
        return Promise.all([
            local.set(this.data),
            ta_database._syncSet(ta_database._syncPayload())
        ])
    },

    init: () => {
        ta_database.configLoad()
        ta_database.checkDatabaseVersion()
    },

    async checkDatabaseVersion() {
        const me = this
        if (this.loading) {
            ok(this.loadingPromise)
            await this.loadingPromise
        }
        b: {
            const cfg0 = await local.get(['version', 'setting', 'exceptions'])
            if (cfg0.version == '9' && me.VERSION == '10') true
            else break b
            me.data.setting = cfg0.setting
            me.data.exceptions = cfg0.exceptions
            await me.configSave()
        }
    },

    // clear history, keep the settings (they are synced from the account)
    reset: async () => {
        const me = ta_database
        const keep = {}
        for (const k of ['version'].concat(me.SYNC_KEYS)) {
            if (me.data && k in me.data) keep[k] = me.data[k]
        }
        await local.clear()
        if (browserHas('localStorage')) localStorage.setItem('config', JSON.stringify(keep))
        me.data = keep
        return local.set(keep)
    },

    remove: key => local.remove(key),

    set: (name, obj) => {
        if (name in ta_database.data) {
            ta_database.data[name] = obj
            return ta_database.configSave()
        }

        var tmp = {};
        tmp[name] = obj;
        return local.set(tmp);
    },

    setOptions: config => {
        var { setting } = ta_database.data;
        var { key, val } = config;
        setting[key] = val;
        return ta_database.set('setting', setting);
    },

    print: () => console.log(ta_database.data)
};

