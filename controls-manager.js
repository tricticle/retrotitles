(() => {
  const STORAGE_KEYS = {
    mappings: 'retrotitles-control-mappings',
    layouts: 'retrotitles-touch-layouts',
    prefs: 'retrotitles-input-prefs',
    legacy: 'gr-keys'
  };

  // Complete RetroPad + Analog Sticks + Hotkeys registry (maps 1:1 to EmulatorJS IDs 0..29 and Browser/Touch actions)
  const ACTIONS = [
    // Movement — Left Analog Joystick
    { id: 'l_up', ejsId: 19, category: 'movement', label: 'Joystick Up', short: 'L↑', defaultKey: 'W', defaultAlt: '', defaultPad: 'LEFT_STICK_Y:-1', svg: 'lstick', isStick: true },
    { id: 'l_down', ejsId: 18, category: 'movement', label: 'Joystick Down', short: 'L↓', defaultKey: 'S', defaultAlt: '', defaultPad: 'LEFT_STICK_Y:+1', svg: 'lstick', isStick: true },
    { id: 'l_left', ejsId: 17, category: 'movement', label: 'Joystick Left', short: 'L←', defaultKey: 'A', defaultAlt: '', defaultPad: 'LEFT_STICK_X:-1', svg: 'lstick', isStick: true },
    { id: 'l_right', ejsId: 16, category: 'movement', label: 'Joystick Right', short: 'L→', defaultKey: 'D', defaultAlt: '', defaultPad: 'LEFT_STICK_X:+1', svg: 'lstick', isStick: true },

    // Movement — D-Pad
    { id: 'up', ejsId: 4, category: 'movement', label: 'D-Pad Up', short: '↑', defaultKey: 'ArrowUp', defaultAlt: '', defaultPad: 'DPAD_UP', svg: '12' },
    { id: 'down', ejsId: 5, category: 'movement', label: 'D-Pad Down', short: '↓', defaultKey: 'ArrowDown', defaultAlt: '', defaultPad: 'DPAD_DOWN', svg: '13' },
    { id: 'left', ejsId: 6, category: 'movement', label: 'D-Pad Left', short: '←', defaultKey: 'ArrowLeft', defaultAlt: '', defaultPad: 'DPAD_LEFT', svg: '14' },
    { id: 'right', ejsId: 7, category: 'movement', label: 'D-Pad Right', short: '→', defaultKey: 'ArrowRight', defaultAlt: '', defaultPad: 'DPAD_RIGHT', svg: '15' },

    // Face & Menu Buttons
    { id: 'a', ejsId: 8, category: 'face', label: 'A / Action', short: 'A', defaultKey: 'Space', defaultAlt: '', defaultPad: 'BUTTON_1', svg: '0' },
    { id: 'b', ejsId: 0, category: 'face', label: 'B / Back', short: 'B', defaultKey: 'X', defaultAlt: '', defaultPad: 'BUTTON_2', svg: '1' },
    { id: 'x', ejsId: 9, category: 'face', label: 'X / Special', short: 'X', defaultKey: 'C', defaultAlt: '', defaultPad: 'BUTTON_3', svg: '3' },
    { id: 'y', ejsId: 1, category: 'face', label: 'Y / Alt', short: 'Y', defaultKey: 'V', defaultAlt: '', defaultPad: 'BUTTON_4', svg: '2' },
    { id: 'start', ejsId: 3, category: 'face', label: 'Start / Pause', short: 'START', defaultKey: 'Enter', defaultAlt: '', defaultPad: 'START', svg: '9' },
    { id: 'select', ejsId: 2, category: 'face', label: 'Select / Coin', short: 'SEL', defaultKey: 'ShiftLeft', defaultAlt: '', defaultPad: 'SELECT', svg: '8' },

    // Shoulders, Triggers & Right Stick
    { id: 'l1', ejsId: 10, category: 'shoulders', label: 'L1 / LB', short: 'L1', defaultKey: 'Q', defaultAlt: '', defaultPad: 'LEFT_TOP_SHOULDER', svg: 'l1' },
    { id: 'r1', ejsId: 11, category: 'shoulders', label: 'R1 / RB', short: 'R1', defaultKey: 'E', defaultAlt: '', defaultPad: 'RIGHT_TOP_SHOULDER', svg: 'r1' },
    { id: 'l2', ejsId: 12, category: 'shoulders', label: 'L2 / LT', short: 'L2', defaultKey: '1', defaultAlt: '', defaultPad: 'LEFT_BOTTOM_SHOULDER', svg: 'l2' },
    { id: 'r2', ejsId: 13, category: 'shoulders', label: 'R2 / RT', short: 'R2', defaultKey: '3', defaultAlt: '', defaultPad: 'RIGHT_BOTTOM_SHOULDER', svg: 'r2' },
    { id: 'l3', ejsId: 14, category: 'shoulders', label: 'L3 (Left Stick Click)', short: 'L3', defaultKey: '2', defaultAlt: '', defaultPad: 'LEFT_STICK', svg: 'lstick' },
    { id: 'r3', ejsId: 15, category: 'shoulders', label: 'R3 (Right Stick Click)', short: 'R3', defaultKey: '4', defaultAlt: '', defaultPad: 'RIGHT_STICK', svg: 'rstick' },
    { id: 'r_up', ejsId: 23, category: 'shoulders', label: 'R-Stick Up', short: 'R↑', defaultKey: 'I', defaultAlt: '', defaultPad: 'RIGHT_STICK_Y:-1', svg: 'rstick', isStick: true },
    { id: 'r_down', ejsId: 22, category: 'shoulders', label: 'R-Stick Down', short: 'R↓', defaultKey: 'K', defaultAlt: '', defaultPad: 'RIGHT_STICK_Y:+1', svg: 'rstick', isStick: true },
    { id: 'r_left', ejsId: 21, category: 'shoulders', label: 'R-Stick Left', short: 'R←', defaultKey: 'J', defaultAlt: '', defaultPad: 'RIGHT_STICK_X:-1', svg: 'rstick', isStick: true },
    { id: 'r_right', ejsId: 20, category: 'shoulders', label: 'R-Stick Right', short: 'R→', defaultKey: 'L', defaultAlt: '', defaultPad: 'RIGHT_STICK_X:+1', svg: 'rstick', isStick: true },

    // Emulator Hotkeys
    { id: 'save_state', ejsId: 24, category: 'hotkeys', label: 'Quick Save State', short: 'SAVE', defaultKey: 'F5', defaultAlt: '', defaultPad: '', svg: '' },
    { id: 'load_state', ejsId: 25, category: 'hotkeys', label: 'Quick Load State', short: 'LOAD', defaultKey: 'F8', defaultAlt: '', defaultPad: '', svg: '' },
    { id: 'next_slot', ejsId: 26, category: 'hotkeys', label: 'Next Save Slot', short: 'SLOT', defaultKey: 'F6', defaultAlt: '', defaultPad: '', svg: '' },
    { id: 'fast_forward', ejsId: 27, category: 'hotkeys', label: 'Fast Forward', short: 'FF', defaultKey: 'Tab', defaultAlt: '', defaultPad: '', svg: '' },
    { id: 'rewind', ejsId: 28, category: 'hotkeys', label: 'Rewind', short: 'REW', defaultKey: 'Backspace', defaultAlt: '', defaultPad: '', svg: '' },
    { id: 'slow_motion', ejsId: 29, category: 'hotkeys', label: 'Slow Motion', short: 'SLOW', defaultKey: 'F7', defaultAlt: '', defaultPad: '', svg: '' }
  ];

  const ACTION_MAP = Object.fromEntries(ACTIONS.map(a => [a.id, a]));

  const DEFAULT_PREFS = {
    movementMode: 'both', // 'both' | 'joystick' | 'dpad'
    mirrorStickAndDpad: true,
    bridgePhysicalInput: true,
    joystickAsAnalogGamepad: true,
    touchOnlyMode: false,
    hapticFeedback: true,
    deadzone: 0.18
  };

  // Key metadata table: [keyCode, code, domKey, ejsName, label]
  const SPECIAL_KEYS = {
    '': [0, '', '', '', 'Unbound'],
    None: [0, '', '', '', 'Unbound'],
    Backspace: [8, 'Backspace', 'Backspace', 'backspace', 'Backspace'],
    Tab: [9, 'Tab', 'Tab', 'tab', 'Tab'],
    Enter: [13, 'Enter', 'Enter', 'enter', 'Enter'],
    Shift: [16, 'ShiftLeft', 'Shift', 'shift', 'Shift'],
    ShiftLeft: [16, 'ShiftLeft', 'Shift', 'shift', 'L-Shift'],
    ShiftRight: [16, 'ShiftRight', 'Shift', 'shift', 'R-Shift'],
    Control: [17, 'ControlLeft', 'Control', 'ctrl', 'Ctrl'],
    ControlLeft: [17, 'ControlLeft', 'Control', 'ctrl', 'L-Ctrl'],
    ControlRight: [17, 'ControlRight', 'Control', 'ctrl', 'R-Ctrl'],
    Alt: [18, 'AltLeft', 'Alt', 'alt', 'Alt'],
    AltLeft: [18, 'AltLeft', 'Alt', 'alt', 'L-Alt'],
    AltRight: [18, 'AltRight', 'Alt', 'alt', 'R-Alt'],
    CapsLock: [20, 'CapsLock', 'CapsLock', 'caps lock', 'CapsLock'],
    Escape: [27, 'Escape', 'Escape', 'escape', 'Esc'],
    Space: [32, 'Space', ' ', 'space', 'Space'],
    PageUp: [33, 'PageUp', 'PageUp', 'page up', 'PgUp'],
    PageDown: [34, 'PageDown', 'PageDown', 'page down', 'PgDn'],
    End: [35, 'End', 'End', 'end', 'End'],
    Home: [36, 'Home', 'Home', 'home', 'Home'],
    ArrowLeft: [37, 'ArrowLeft', 'ArrowLeft', 'left arrow', '← Arrow'],
    ArrowUp: [38, 'ArrowUp', 'ArrowUp', 'up arrow', '↑ Arrow'],
    ArrowRight: [39, 'ArrowRight', 'ArrowRight', 'right arrow', '→ Arrow'],
    ArrowDown: [40, 'ArrowDown', 'ArrowDown', 'down arrow', '↓ Arrow'],
    Insert: [45, 'Insert', 'Insert', 'insert', 'Insert'],
    Delete: [46, 'Delete', 'Delete', 'delete', 'Delete'],
    Semicolon: [186, 'Semicolon', ';', 'semi-colon', ';'],
    Equal: [187, 'Equal', '=', 'equal sign', '='],
    Comma: [188, 'Comma', ',', 'comma', ','],
    Minus: [189, 'Minus', '-', 'dash', '-'],
    Period: [190, 'Period', '.', 'period', '.'],
    Slash: [191, 'Slash', '/', 'forward slash', '/'],
    Backquote: [192, 'Backquote', '`', 'grave accent', '`'],
    BracketLeft: [219, 'BracketLeft', '[', 'open bracket', '['],
    Backslash: [220, 'Backslash', '\\', 'back slash', '\\'],
    BracketRight: [221, 'BracketRight', ']', 'close braket', ']'],
    Quote: [222, 'Quote', "'", 'single quote', "'"],
    NumpadMultiply: [106, 'NumpadMultiply', '*', 'multiply', 'Num *'],
    NumpadAdd: [107, 'NumpadAdd', '+', 'add', 'Num +'],
    NumpadSubtract: [109, 'NumpadSubtract', '-', 'subtract', 'Num -'],
    NumpadDecimal: [110, 'NumpadDecimal', '.', 'decimal point', 'Num .'],
    NumpadDivide: [111, 'NumpadDivide', '/', 'divide', 'Num /'],
    NumpadEnter: [13, 'NumpadEnter', 'Enter', 'enter', 'Num Enter']
  };
  for (let i = 1; i <= 12; i++) {
    SPECIAL_KEYS['F' + i] = [111 + i, 'F' + i, 'F' + i, 'f' + i, 'F' + i];
  }
  for (let i = 0; i <= 9; i++) {
    SPECIAL_KEYS['Numpad' + i] = [96 + i, 'Numpad' + i, String(i), 'numpad ' + i, 'Num ' + i];
  }

  function buildKeyOptionsList() {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const digits = '0123456789'.split('');
    const fkeys = Array.from({ length: 12 }, (_, i) => 'F' + (i + 1));
    const numpad = Array.from({ length: 10 }, (_, i) => 'Numpad' + i);
    return [
      '', 'Space', 'Enter', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'Tab', 'Backspace', 'Escape',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      ...letters, ...digits, ...fkeys,
      'Comma', 'Period', 'Slash', 'Semicolon', 'Quote', 'BracketLeft', 'BracketRight', 'Backslash', 'Minus', 'Equal', 'Backquote',
      'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete',
      ...numpad, 'NumpadEnter', 'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal'
    ];
  }
  const KEY_OPTIONS = buildKeyOptionsList();

  function keySpec(name) {
    if (!name || name === 'None') return { name: '', keyCode: 0, code: '', key: '', ejsName: '', label: 'Unbound' };
    if (SPECIAL_KEYS[name]) {
      const [keyCode, code, key, ejsName, label] = SPECIAL_KEYS[name];
      return { name, keyCode, code, key, ejsName, label };
    }
    if (/^[A-Z]$/.test(name)) {
      return { name, keyCode: name.charCodeAt(0), code: 'Key' + name, key: name.toLowerCase(), ejsName: name.toLowerCase(), label: name };
    }
    if (/^[0-9]$/.test(name)) {
      return { name, keyCode: name.charCodeAt(0), code: 'Digit' + name, key: name, ejsName: name, label: name };
    }
    return { name: '', keyCode: 0, code: '', key: '', ejsName: '', label: String(name) };
  }

  function normalizeCapturedKey(event) {
    if (!event) return '';
    const code = String(event.code || '');
    const key = String(event.key || '');
    if (code === 'Space' || key === ' ') return 'Space';
    if (SPECIAL_KEYS[code]) return code;
    if (SPECIAL_KEYS[key]) return key;
    if (/^Key([A-Z])$/.test(code)) return code.slice(3);
    if (/^Digit([0-9])$/.test(code)) return code.slice(5);
    if (/^[a-zA-Z]$/.test(key)) return key.toUpperCase();
    if (/^[0-9]$/.test(key)) return key;
    const byDomKey = Object.entries(SPECIAL_KEYS).find(([, v]) => v[2] === key && v[2] !== '');
    return byDomKey ? byDomKey[0] : '';
  }

  function padLabel(val) {
    if (!val) return 'None';
    const map = {
      BUTTON_1: 'Pad A / South',
      BUTTON_2: 'Pad B / East',
      BUTTON_3: 'Pad X / West',
      BUTTON_4: 'Pad Y / North',
      LEFT_TOP_SHOULDER: 'Pad L1 / LB',
      RIGHT_TOP_SHOULDER: 'Pad R1 / RB',
      LEFT_BOTTOM_SHOULDER: 'Pad L2 / LT',
      RIGHT_BOTTOM_SHOULDER: 'Pad R2 / RT',
      SELECT: 'Pad Select',
      START: 'Pad Start',
      LEFT_STICK: 'Pad L3',
      RIGHT_STICK: 'Pad R3',
      DPAD_UP: 'Pad D-Up',
      DPAD_DOWN: 'Pad D-Down',
      DPAD_LEFT: 'Pad D-Left',
      DPAD_RIGHT: 'Pad D-Right',
      'LEFT_STICK_X:-1': 'L-Stick ←',
      'LEFT_STICK_X:+1': 'L-Stick →',
      'LEFT_STICK_Y:-1': 'L-Stick ↑',
      'LEFT_STICK_Y:+1': 'L-Stick ↓',
      'RIGHT_STICK_X:-1': 'R-Stick ←',
      'RIGHT_STICK_X:+1': 'R-Stick →',
      'RIGHT_STICK_Y:-1': 'R-Stick ↑',
      'RIGHT_STICK_Y:+1': 'R-Stick ↓'
    };
    if (map[val]) return map[val];
    if (/^\d+$/.test(String(val))) return 'Btn ' + val;
    return String(val);
  }

  const PRESETS = {
    default: {
      name: 'Dual-Stick + D-Pad (Default)',
      bindings: Object.fromEntries(ACTIONS.map(a => [a.id, { key: a.defaultKey, alt: a.defaultAlt, pad: a.defaultPad }]))
    },
    classic: {
      name: 'Classic Retro (Arrows + Z/X/A/S)',
      bindings: {
        l_up: { key: 'W', alt: '', pad: 'LEFT_STICK_Y:-1' },
        l_down: { key: 'S', alt: '', pad: 'LEFT_STICK_Y:+1' },
        l_left: { key: 'A', alt: '', pad: 'LEFT_STICK_X:-1' },
        l_right: { key: 'D', alt: '', pad: 'LEFT_STICK_X:+1' },
        up: { key: 'ArrowUp', alt: '', pad: 'DPAD_UP' },
        down: { key: 'ArrowDown', alt: '', pad: 'DPAD_DOWN' },
        left: { key: 'ArrowLeft', alt: '', pad: 'DPAD_LEFT' },
        right: { key: 'ArrowRight', alt: '', pad: 'DPAD_RIGHT' },
        a: { key: 'X', alt: 'Space', pad: 'BUTTON_1' },
        b: { key: 'Z', alt: '', pad: 'BUTTON_2' },
        x: { key: 'C', alt: '', pad: 'BUTTON_3' },
        y: { key: 'F', alt: '', pad: 'BUTTON_4' },
        start: { key: 'Enter', alt: '', pad: 'START' },
        select: { key: 'V', alt: 'ShiftLeft', pad: 'SELECT' },
        l1: { key: 'Q', alt: '', pad: 'LEFT_TOP_SHOULDER' },
        r1: { key: 'E', alt: '', pad: 'RIGHT_TOP_SHOULDER' },
        l2: { key: '1', alt: '', pad: 'LEFT_BOTTOM_SHOULDER' },
        r2: { key: 'R', alt: '', pad: 'RIGHT_BOTTOM_SHOULDER' }
      }
    },
    action_rpg: {
      name: 'Action / Fighting (WASD + J/K/U/I)',
      bindings: {
        l_up: { key: 'W', alt: '', pad: 'LEFT_STICK_Y:-1' },
        l_down: { key: 'S', alt: '', pad: 'LEFT_STICK_Y:+1' },
        l_left: { key: 'A', alt: '', pad: 'LEFT_STICK_X:-1' },
        l_right: { key: 'D', alt: '', pad: 'LEFT_STICK_X:+1' },
        up: { key: 'ArrowUp', alt: '', pad: 'DPAD_UP' },
        down: { key: 'ArrowDown', alt: '', pad: 'DPAD_DOWN' },
        left: { key: 'ArrowLeft', alt: '', pad: 'DPAD_LEFT' },
        right: { key: 'ArrowRight', alt: '', pad: 'DPAD_RIGHT' },
        a: { key: 'K', alt: 'Space', pad: 'BUTTON_1' },
        b: { key: 'J', alt: '', pad: 'BUTTON_2' },
        x: { key: 'U', alt: '', pad: 'BUTTON_3' },
        y: { key: 'I', alt: '', pad: 'BUTTON_4' },
        start: { key: 'Enter', alt: '', pad: 'START' },
        select: { key: 'Tab', alt: '', pad: 'SELECT' },
        l1: { key: 'Q', alt: '', pad: 'LEFT_TOP_SHOULDER' },
        r1: { key: 'O', alt: '', pad: 'RIGHT_TOP_SHOULDER' },
        l2: { key: 'ShiftLeft', alt: '', pad: 'LEFT_BOTTOM_SHOULDER' },
        r2: { key: 'L', alt: '', pad: 'RIGHT_BOTTOM_SHOULDER' }
      }
    },
    player2_default: {
      name: 'Player 2 Default (Numpad + / . ,)',
      bindings: {
        l_up: { key: 'Numpad8', alt: '', pad: 'LEFT_STICK_Y:-1' },
        l_down: { key: 'Numpad5', alt: '', pad: 'LEFT_STICK_Y:+1' },
        l_left: { key: 'Numpad4', alt: '', pad: 'LEFT_STICK_X:-1' },
        l_right: { key: 'Numpad6', alt: '', pad: 'LEFT_STICK_X:+1' },
        up: { key: 'Numpad8', alt: '', pad: 'DPAD_UP' },
        down: { key: 'Numpad2', alt: '', pad: 'DPAD_DOWN' },
        left: { key: 'Numpad4', alt: '', pad: 'DPAD_LEFT' },
        right: { key: 'Numpad6', alt: '', pad: 'DPAD_RIGHT' },
        a: { key: 'Numpad0', alt: '', pad: 'BUTTON_1' },
        b: { key: 'NumpadDecimal', alt: '', pad: 'BUTTON_2' },
        x: { key: 'NumpadEnter', alt: '', pad: 'BUTTON_3' },
        y: { key: 'NumpadAdd', alt: '', pad: 'BUTTON_4' },
        start: { key: 'Numpad9', alt: '', pad: 'START' },
        select: { key: 'Numpad7', alt: '', pad: 'SELECT' }
      }
    }
  };

  function defaultBindingFor(actionId, playerIndex = 0) {
    if (playerIndex > 0) {
      const p2 = playerIndex === 1 ? PRESETS.player2_default.bindings[actionId] : null;
      const base = ACTION_MAP[actionId];
      if (p2) return { key: p2.key || '', alt: p2.alt || '', pad: p2.pad ?? base?.defaultPad ?? '' };
      return { key: '', alt: '', pad: base?.defaultPad || '' };
    }
    const base = ACTION_MAP[actionId];
    return base ? { key: base.defaultKey, alt: base.defaultAlt, pad: base.defaultPad } : { key: '', alt: '', pad: '' };
  }

  function normalizeEntry(raw, actionId, playerIndex = 0) {
    const def = defaultBindingFor(actionId, playerIndex);
    if (typeof raw === 'string') {
      return { key: raw, alt: def.alt, pad: def.pad };
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return {
        key: typeof raw.key === 'string' ? raw.key : def.key,
        alt: typeof raw.alt === 'string' ? raw.alt : def.alt,
        pad: typeof raw.pad === 'string' ? raw.pad : def.pad
      };
    }
    return def;
  }

  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const isSafeKey = k => typeof k === 'string' && k.length > 0 && !FORBIDDEN_KEYS.has(k);

  function sanitizePrefs(raw, base = DEFAULT_PREFS) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = {
      movementMode: Object.prototype.hasOwnProperty.call(src, 'movementMode') ? src.movementMode : base.movementMode,
      mirrorStickAndDpad: Object.prototype.hasOwnProperty.call(src, 'mirrorStickAndDpad') ? Boolean(src.mirrorStickAndDpad) : Boolean(base.mirrorStickAndDpad),
      bridgePhysicalInput: Object.prototype.hasOwnProperty.call(src, 'bridgePhysicalInput') ? Boolean(src.bridgePhysicalInput) : Boolean(base.bridgePhysicalInput),
      joystickAsAnalogGamepad: Object.prototype.hasOwnProperty.call(src, 'joystickAsAnalogGamepad') ? Boolean(src.joystickAsAnalogGamepad) : Boolean(base.joystickAsAnalogGamepad),
      touchOnlyMode: Object.prototype.hasOwnProperty.call(src, 'touchOnlyMode') ? Boolean(src.touchOnlyMode) : Boolean(base.touchOnlyMode),
      hapticFeedback: Object.prototype.hasOwnProperty.call(src, 'hapticFeedback') ? Boolean(src.hapticFeedback) : Boolean(base.hapticFeedback),
      deadzone: Object.prototype.hasOwnProperty.call(src, 'deadzone') ? src.deadzone : base.deadzone
    };
    if (!['both', 'joystick', 'dpad'].includes(out.movementMode)) out.movementMode = base.movementMode || 'both';
    const dz = Number(out.deadzone);
    out.deadzone = Math.max(0.05, Math.min(0.45, Number.isFinite(dz) ? dz : DEFAULT_PREFS.deadzone));
    return out;
  }

  function readStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function readPrefs() {
    const saved = readStorage(STORAGE_KEYS.prefs, {});
    return sanitizePrefs(saved, DEFAULT_PREFS);
  }

  function savePrefs(next) {
    const merged = sanitizePrefs(next, readPrefs());
    writeStorage(STORAGE_KEYS.prefs, merged);
    return merged;
  }

  function scopeStorageKey(scope, playerIndex = 0) {
    const rawBase = typeof scope === 'string' && isSafeKey(scope) ? scope : 'default';
    const base = isSafeKey(rawBase) ? rawBase : 'default';
    const p = Number.isInteger(playerIndex) && playerIndex > 0 ? playerIndex : 0;
    return p > 0 ? base + ':p' + p : base;
  }

  function resolvePlayerMapping(allMappings, scope = 'default', fallbackSystem = '', playerIndex = 0) {
    const store = allMappings && typeof allMappings === 'object' ? allMappings : {};
    const getScope = key => (isSafeKey(key) && Object.prototype.hasOwnProperty.call(store, key) && store[key] && typeof store[key] === 'object') ? store[key] : {};
    const defScope = getScope(scopeStorageKey('default', playerIndex));
    const sysScope = fallbackSystem ? getScope(scopeStorageKey(fallbackSystem, playerIndex)) : {};
    const curScope = scope && scope !== 'default' ? getScope(scopeStorageKey(scope, playerIndex)) : {};

    const resolved = {};
    for (const action of ACTIONS) {
      const raw = Object.prototype.hasOwnProperty.call(curScope, action.id)
        ? curScope[action.id]
        : Object.prototype.hasOwnProperty.call(sysScope, action.id)
          ? sysScope[action.id]
          : Object.prototype.hasOwnProperty.call(defScope, action.id)
            ? defScope[action.id]
            : null;
      resolved[action.id] = normalizeEntry(raw, action.id, playerIndex);
    }
    return resolved;
  }

  function buildEjsDefaultControls(allMappings, scope = 'default', system = '') {
    const result = { 0: {}, 1: {}, 2: {}, 3: {} };
    for (let p = 0; p < 4; p++) {
      const map = resolvePlayerMapping(allMappings, scope, system, p);
      for (const action of ACTIONS) {
        const entry = map[action.id];
        const spec = keySpec(entry.key);
        const padVal = entry.pad || '';
        if (spec.ejsName || padVal) {
          result[p][action.ejsId] = {
            value: spec.ejsName || '',
            value2: padVal
          };
        }
      }
    }
    return result;
  }

  // Build alt/mirror key bindings map for EmulatorJS secondary & joystick<->dpad mirroring
  function buildEjsBridgeTable(allMappings, scope = 'default', system = '', prefs = readPrefs()) {
    const map = resolvePlayerMapping(allMappings, scope, system, 0);
    const keyToIds = {};
    const add = (keyName, ejsId) => {
      const s = keySpec(keyName);
      if (!s.keyCode) return;
      if (!keyToIds[s.keyCode]) keyToIds[s.keyCode] = [];
      if (!keyToIds[s.keyCode].includes(ejsId)) keyToIds[s.keyCode].push(ejsId);
    };

    for (const action of ACTIONS) {
      const entry = map[action.id];
      if (entry.alt) add(entry.alt, action.ejsId);
    }

    if (prefs.mirrorStickAndDpad) {
      const pairs = [
        ['l_up', 'up'],
        ['l_down', 'down'],
        ['l_left', 'left'],
        ['l_right', 'right']
      ];
      for (const [stickId, dpadId] of pairs) {
        const stickAction = ACTION_MAP[stickId];
        const dpadAction = ACTION_MAP[dpadId];
        const stickEntry = map[stickId];
        const dpadEntry = map[dpadId];
        if (stickEntry?.key) add(stickEntry.key, dpadAction.ejsId);
        if (stickEntry?.alt) add(stickEntry.alt, dpadAction.ejsId);
        if (dpadEntry?.key) add(dpadEntry.key, stickAction.ejsId);
        if (dpadEntry?.alt) add(dpadEntry.alt, stickAction.ejsId);
      }
    }
    return keyToIds;
  }

  function hasNativeAnalog(system) {
    return ['n64', 'psx', 'psp', 'segaSaturn'].includes(String(system || ''));
  }

  function faceButtonsForSystem(system) {
    switch (system) {
      case 'nes':
      case 'segaMS':
      case 'segaGG':
      case 'atari7800':
      case 'lynx':
      case 'ngp':
      case 'pce':
        return [
          { type: 'button', text: 'B', id: 'b', location: 'right', right: 75, top: 70, bold: true, input_value: 0 },
          { type: 'button', text: 'A', id: 'a', location: 'right', right: 5, top: 70, bold: true, input_value: 8 },
          { type: 'button', text: 'Start', id: 'start', location: 'center', left: 60, fontSize: 15, block: true, input_value: 3 },
          { type: 'button', text: 'Select', id: 'select', location: 'center', left: -5, fontSize: 15, block: true, input_value: 2 }
        ];
      case 'gb':
      case 'gba':
        return [
          { type: 'button', text: 'B', id: 'b', location: 'right', left: 10, top: 70, bold: true, input_value: 0 },
          { type: 'button', text: 'A', id: 'a', location: 'right', left: 81, top: 40, bold: true, input_value: 8 },
          { type: 'button', text: 'Start', id: 'start', location: 'center', left: 60, fontSize: 15, block: true, input_value: 3 },
          { type: 'button', text: 'Select', id: 'select', location: 'center', left: -5, fontSize: 15, block: true, input_value: 2 },
          ...(system === 'gba' ? [
            { type: 'button', text: 'L', id: 'l', location: 'left', left: 3, top: -90, bold: true, block: true, input_value: 10 },
            { type: 'button', text: 'R', id: 'r', location: 'right', right: 3, top: -90, bold: true, block: true, input_value: 11 }
          ] : [])
        ];
      case 'segaMD':
      case 'segaCD':
      case 'sega32x':
        return [
          { type: 'button', text: 'A', id: 'a', location: 'right', right: 145, top: 70, bold: true, input_value: 1 },
          { type: 'button', text: 'B', id: 'b', location: 'right', right: 75, top: 70, bold: true, input_value: 0 },
          { type: 'button', text: 'C', id: 'c', location: 'right', right: 5, top: 70, bold: true, input_value: 8 },
          { type: 'button', text: 'X', id: 'x', location: 'right', right: 145, top: 0, bold: true, input_value: 10 },
          { type: 'button', text: 'Y', id: 'y', location: 'right', right: 75, top: 0, bold: true, input_value: 9 },
          { type: 'button', text: 'Z', id: 'z', location: 'right', right: 5, top: 0, bold: true, input_value: 11 },
          { type: 'button', text: 'Mode', id: 'mode', location: 'center', left: -5, fontSize: 15, block: true, input_value: 2 },
          { type: 'button', text: 'Start', id: 'start', location: 'center', left: 60, fontSize: 15, block: true, input_value: 3 }
        ];
      case 'n64':
        return [
          { type: 'button', text: 'B', id: 'b', location: 'right', left: -10, top: 95, input_value: 1, bold: true },
          { type: 'button', text: 'A', id: 'a', location: 'right', left: 40, top: 150, input_value: 0, bold: true },
          { type: 'button', text: 'Start', id: 'start', location: 'center', left: 30, top: -10, fontSize: 15, block: true, input_value: 3 },
          { type: 'button', text: 'L', id: 'l', block: true, location: 'top', left: 10, top: -40, bold: true, input_value: 10 },
          { type: 'button', text: 'R', id: 'r', block: true, location: 'top', right: 10, top: -40, bold: true, input_value: 11 },
          { type: 'button', text: 'Z', id: 'z', block: true, location: 'top', left: 10, bold: true, input_value: 12 },
          { fontSize: 20, type: 'button', text: 'CU', id: 'cu', joystickInput: true, location: 'right', left: 25, top: -65, input_value: 23 },
          { fontSize: 20, type: 'button', text: 'CD', id: 'cd', joystickInput: true, location: 'right', left: 25, top: 15, input_value: 22 },
          { fontSize: 20, type: 'button', text: 'CL', id: 'cl', joystickInput: true, location: 'right', left: -15, top: -25, input_value: 21 },
          { fontSize: 20, type: 'button', text: 'CR', id: 'cr', joystickInput: true, location: 'right', left: 65, top: -25, input_value: 20 }
        ];
      case 'psp':
        return [
          { type: 'button', text: '△', id: 'x', location: 'right', left: 40, bold: true, input_value: 9 },
          { type: 'button', text: '□', id: 'y', location: 'right', top: 40, bold: true, input_value: 1 },
          { type: 'button', text: '○', id: 'a', location: 'right', left: 81, top: 40, bold: true, input_value: 8 },
          { type: 'button', text: '×', id: 'b', location: 'right', left: 40, top: 80, bold: true, input_value: 0 },
          { type: 'button', text: 'L', id: 'l', location: 'left', left: 3, top: -100, bold: true, block: true, input_value: 10 },
          { type: 'button', text: 'R', id: 'r', location: 'right', right: 3, top: -100, bold: true, block: true, input_value: 11 },
          { type: 'button', text: 'Start', id: 'start', location: 'center', left: 60, fontSize: 15, block: true, input_value: 3 },
          { type: 'button', text: 'Select', id: 'select', location: 'center', left: -5, fontSize: 15, block: true, input_value: 2 }
        ];
      case 'atari2600':
        return [
          { type: 'button', text: 'Fire', id: 'button_1', location: 'right', right: 10, top: 70, bold: true, input_value: 0 },
          { type: 'button', text: 'Reset', id: 'reset', location: 'center', left: 60, fontSize: 15, block: true, input_value: 3 },
          { type: 'button', text: 'Select', id: 'select', location: 'center', left: -5, fontSize: 15, block: true, input_value: 2 }
        ];
      default:
        // SNES, NDS, PSX, Arcade, DOS, etc.
        return [
          { type: 'button', text: 'X', id: 'x', location: 'right', left: 40, bold: true, input_value: 9 },
          { type: 'button', text: 'Y', id: 'y', location: 'right', top: 40, bold: true, input_value: 1 },
          { type: 'button', text: 'A', id: 'a', location: 'right', left: 81, top: 40, bold: true, input_value: 8 },
          { type: 'button', text: 'B', id: 'b', location: 'right', left: 40, top: 80, bold: true, input_value: 0 },
          { type: 'button', text: 'L', id: 'l', location: 'left', left: 3, top: -100, bold: true, block: true, input_value: 10 },
          { type: 'button', text: 'R', id: 'r', location: 'right', right: 3, top: -100, bold: true, block: true, input_value: 11 },
          { type: 'button', text: 'Start', id: 'start', location: 'center', left: 60, fontSize: 15, block: true, input_value: 3 },
          { type: 'button', text: 'Select', id: 'select', location: 'center', left: -5, fontSize: 15, block: true, input_value: 2 }
        ];
    }
  }

  // Generate EmulatorJS VirtualGamepadSettings respecting 'both' (Default), 'joystick', or 'dpad'
  function buildEjsVirtualGamepadSettings(system, movementMode = 'both') {
    const mode = ['both', 'joystick', 'dpad'].includes(movementMode) ? movementMode : 'both';
    const analog = hasNativeAnalog(system);
    const items = [...faceButtonsForSystem(system)];

    // Add L2/R2 for PSX / Saturn / Arcade
    if (['psx', 'segaSaturn', 'arcade', 'mame'].includes(system)) {
      items.push(
        { type: 'button', text: 'L2', id: 'l2', location: 'left', left: 64, top: -100, bold: true, block: true, input_value: 12 },
        { type: 'button', text: 'R2', id: 'r2', location: 'right', right: 64, top: -100, bold: true, block: true, input_value: 13 }
      );
    }

    if (mode === 'joystick') {
      // Pure Joystick mode — centered inside .ejs_virtualGamepad_left
      items.push({
        type: 'zone',
        id: 'stick',
        location: 'left',
        left: '50%',
        top: '50%',
        color: '#215ee8',
        joystickInput: analog,
        inputValues: analog ? [16, 17, 18, 19] : [4, 5, 6, 7]
      });
    } else if (mode === 'both') {
      // Default Both mode — Analog Thumbstick anchored at bottom of .b_stick + D-Pad anchored cleanly at top of .ejs_virtualGamepad_left
      items.push({
        type: 'zone',
        id: 'stick',
        location: 'left',
        left: '50%',
        top: '50%',
        color: '#215ee8',
        joystickInput: analog,
        inputValues: analog ? [16, 17, 18, 19] : [4, 5, 6, 7]
      });
      items.push({
        type: 'dpad',
        id: 'dpad',
        location: 'left',
        left: '14%',
        top: '0%',
        joystickInput: false,
        inputValues: [4, 5, 6, 7]
      });
    } else {
      // D-Pad button cross only
      items.push({
        type: 'dpad',
        id: 'dpad',
        location: 'left',
        left: '0%',
        top: '0%',
        joystickInput: false,
        inputValues: [4, 5, 6, 7]
      });
    }

    items.push(
      { type: 'button', text: 'Fast', id: 'speed_fast', location: 'center', left: -35, top: 50, fontSize: 15, block: true, input_value: 27 },
      { type: 'button', text: 'Slow', id: 'speed_slow', location: 'center', left: 95, top: 50, fontSize: 15, block: true, input_value: 29 }
    );
    return items;
  }

  function legacySimpleMap(resolvedMapping) {
    const out = {};
    for (const action of ACTIONS) {
      out[action.id] = resolvedMapping[action.id]?.key || action.defaultKey || '';
    }
    return out;
  }

  function buildKeyboardLookupForSpecs() {
    const table = {};
    for (const k of KEY_OPTIONS) {
      if (!k) continue;
      table[k] = keySpec(k);
    }
    for (const [k, v] of Object.entries(SPECIAL_KEYS)) {
      if (!k || k === 'None') continue;
      table[k] = { name: k, keyCode: v[0], code: v[1], key: v[2], ejsName: v[3], label: v[4] };
    }
    return table;
  }

  const MIRROR_PAIRS = [
    ['l_up', 'up'],
    ['l_down', 'down'],
    ['l_left', 'left'],
    ['l_right', 'right']
  ];

  const VIRTUAL_PAD_ID = 'RetroTitles Virtual Joystick';

  function isVirtualGamepad(gamepad) {
    return Boolean(gamepad && typeof gamepad.id === 'string' && gamepad.id.includes(VIRTUAL_PAD_ID));
  }

  function normalizeAnalogAxes(x, y, deadzone = DEFAULT_PREFS.deadzone) {
    const dz = Math.max(0.05, Math.min(0.45, Number.isFinite(Number(deadzone)) ? Number(deadzone) : DEFAULT_PREFS.deadzone));
    const mag = Math.hypot(x || 0, y || 0);
    if (mag < dz || mag === 0) return { x: 0, y: 0, active: false, magnitude: 0 };
    const clampedMag = Math.min(1, mag);
    const scaled = (clampedMag - dz) / (1 - dz);
    return {
      x: Math.max(-1, Math.min(1, (x / mag) * scaled)),
      y: Math.max(-1, Math.min(1, (y / mag) * scaled)),
      active: true,
      magnitude: scaled
    };
  }

  window.__retrotitlesControls = {
    STORAGE_KEYS,
    ACTIONS,
    ACTION_MAP,
    DEFAULT_PREFS,
    MIRROR_PAIRS,
    VIRTUAL_PAD_ID,
    KEY_OPTIONS,
    PRESETS,
    keySpec,
    normalizeCapturedKey,
    padLabel,
    defaultBindingFor,
    normalizeEntry,
    readPrefs,
    savePrefs,
    scopeStorageKey,
    resolvePlayerMapping,
    buildEjsDefaultControls,
    buildEjsBridgeTable,
    buildEjsVirtualGamepadSettings,
    legacySimpleMap,
    buildKeyboardLookupForSpecs,
    isVirtualGamepad,
    normalizeAnalogAxes
  };
})();
