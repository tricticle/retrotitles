(() => {
  const norm = path => {
    const parts = [];
    String(path || '').replace(/\\/g, '/').split('/').forEach(part => {
      if (part === '..') parts.pop();
      else if (part && part !== '.') parts.push(part);
    });
    return parts.join('/');
  };

  const toAscii = bytes => {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      const c = bytes[i];
      out += (c >= 32 && c < 127) ? String.fromCharCode(c) : ' ';
    }
    return out;
  };

  function detectEngineString(ascii) {
    if (!ascii) return { system: '', name: '' };
    if (/UnityPlayer|UnityEngine|il2cpp|Unity\.Licensing/i.test(ascii)) return { system: 'unity', name: 'Unity' };
    if (/UnrealEngine|UE4Game|UE5Game|UnrealBuildTool/i.test(ascii)) return { system: 'unreal', name: 'Unreal Engine' };
    if (/Ren'?Py|_renpy|renpy\.exe|lib\/python/i.test(ascii)) return { system: 'renpy', name: "Ren'Py" };
    if (/RGSS\d|RGSSAD|RPG_RT|RPG\s*Maker|rpg_core|rmmz_core|nw_elf|nw\.dll|node-webkit/i.test(ascii)) return { system: 'rpgm', name: 'RPGM' };
    if (/Tyrano|WebGAL|KiriKiri|KRKR|krkrz|Artemis|NScripter|Electron|Visual\s*Novel|Live2D/i.test(ascii)) return { system: 'vn', name: 'VN' };
    if (/Godot\s*Engine|godot/i.test(ascii)) return { system: 'godot', name: 'Godot' };
    return { system: '', name: '' };
  }

  function findEmbeddedZipOffset(tailBytes, tailBaseOffset, peEndOffset = 0) {
    if (!tailBytes || tailBytes.length < 22) return -1;
    // Search backwards for End of Central Directory signature PK\x05\x06 (0x06054b50)
    for (let i = tailBytes.length - 22; i >= 0; i--) {
      if (
        tailBytes[i] === 0x50 && tailBytes[i + 1] === 0x4B &&
        tailBytes[i + 2] === 0x05 && tailBytes[i + 3] === 0x06
      ) {
        const dv = new DataView(tailBytes.buffer, tailBytes.byteOffset + i, 22);
        const commentLen = dv.getUint16(20, true);
        if (i + 22 + commentLen <= tailBytes.length) {
          const cdSize = dv.getUint32(12, true);
          const cdOffset = dv.getUint32(16, true);
          const eocdAbs = tailBaseOffset + i;
          const candidate = eocdAbs - cdSize - cdOffset;
          if (candidate >= 0 && candidate < eocdAbs) return candidate;
          if (peEndOffset > 0 && peEndOffset < eocdAbs) return peEndOffset;
        }
      }
    }
    return -1;
  }

  async function inspectExePayload(blob) {
    const empty = {
      isWindowsPE: false,
      arch: '',
      peEndOffset: 0,
      embeddedZipOffset: -1,
      engineSystem: '',
      engineName: ''
    };
    if (!blob || blob.size < 64) return empty;
    const headLen = Math.min(blob.size, 262144);
    const headBytes = new Uint8Array(await blob.slice(0, headLen).arrayBuffer());
    if (headBytes[0] !== 0x4D || headBytes[1] !== 0x5A) return empty;
    const dv = new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength);
    const lfanew = dv.getUint32(0x3C, true);
    const isWindowsPE = lfanew >= 64 && lfanew + 24 <= headBytes.length &&
      headBytes[lfanew] === 0x50 && headBytes[lfanew + 1] === 0x45 &&
      headBytes[lfanew + 2] === 0x00 && headBytes[lfanew + 3] === 0x00;
    if (!isWindowsPE) return empty;

    const machine = dv.getUint16(lfanew + 4, true);
    const arch = machine === 0x8664 ? 'x64' : machine === 0x014C ? 'x86' : machine === 0xAA64 ? 'arm64' : 'pe';
    const numSections = dv.getUint16(lfanew + 6, true);
    const optHeaderSize = dv.getUint16(lfanew + 20, true);
    const secStart = lfanew + 24 + optHeaderSize;
    let peEndOffset = 0;
    for (let s = 0; s < numSections && secStart + (s + 1) * 40 <= headBytes.length; s++) {
      const off = secStart + s * 40;
      const rawSize = dv.getUint32(off + 16, true);
      const rawPtr = dv.getUint32(off + 20, true);
      if (rawPtr + rawSize > peEndOffset) peEndOffset = rawPtr + rawSize;
    }

    const tailLen = Math.min(blob.size, 524288);
    const tailBase = blob.size - tailLen;
    const tailBytes = tailBase === 0 && headLen >= tailLen
      ? headBytes
      : new Uint8Array(await blob.slice(tailBase).arrayBuffer());

    let embeddedZipOffset = findEmbeddedZipOffset(tailBytes, tailBase, peEndOffset);
    if (embeddedZipOffset >= 0 && embeddedZipOffset + 4 <= blob.size) {
      const sig = new Uint8Array(await blob.slice(embeddedZipOffset, embeddedZipOffset + 4).arrayBuffer());
      if (!(sig[0] === 0x50 && sig[1] === 0x4B && sig[2] === 0x03 && sig[3] === 0x04)) {
        // Fallback: check directly at peEndOffset if valid ZIP local header starts there
        if (peEndOffset > 0 && peEndOffset + 4 <= blob.size) {
          const peSig = new Uint8Array(await blob.slice(peEndOffset, peEndOffset + 4).arrayBuffer());
          embeddedZipOffset = (peSig[0] === 0x50 && peSig[1] === 0x4B && peSig[2] === 0x03 && peSig[3] === 0x04)
            ? peEndOffset
            : -1;
        } else {
          embeddedZipOffset = -1;
        }
      }
    }

    let sigMatch = detectEngineString(toAscii(headBytes));
    if (!sigMatch.system && tailBytes !== headBytes) {
      sigMatch = detectEngineString(toAscii(tailBytes.subarray(Math.max(0, tailBytes.length - 262144))));
    }
    if (!sigMatch.system && peEndOffset > headLen && peEndOffset < tailBase) {
      const midSlice = new Uint8Array(await blob.slice(peEndOffset - Math.min(peEndOffset, 65536), Math.min(blob.size, peEndOffset + 131072)).arrayBuffer());
      sigMatch = detectEngineString(toAscii(midSlice));
    }

    return {
      isWindowsPE: true,
      arch,
      peEndOffset,
      embeddedZipOffset,
      engineSystem: sigMatch.system,
      engineName: sigMatch.name
    };
  }

  async function extractZipOverlayEntries(blob, zipOffset, ensureJSZipFn, prefixBase = '') {
    const zipBlob = zipOffset > 0 ? blob.slice(zipOffset) : blob;
    if (window.__zip && window.__zip.ZipReader && window.__zip.BlobReader && window.__zip.BlobWriter) {
      try {
        const zr = new window.__zip.ZipReader(new window.__zip.BlobReader(zipBlob));
        const items = await zr.getEntries();
        const out = [];
        for (const e of items) {
          if (!e || e.directory || e.filename.startsWith('__MACOSX')) continue;
          const cleanName = norm((prefixBase ? prefixBase + '/' : '') + e.filename);
          if (!cleanName) continue;
          out.push({
            name: cleanName,
            get: () => e.getData(new window.__zip.BlobWriter())
          });
        }
        return out;
      } catch (zipErr) {}
    }
    if (typeof ensureJSZipFn === 'function') await ensureJSZipFn();
    if (!window.JSZip) throw new Error('JSZip is unavailable to unpack executable payload.');
    const z = await window.JSZip.loadAsync(zipBlob);
    const out = [];
    for (const fileName of Object.keys(z.files)) {
      const item = z.files[fileName];
      if (!item || item.dir || fileName.startsWith('__MACOSX')) continue;
      const cleanName = norm((prefixBase ? prefixBase + '/' : '') + fileName);
      out.push({
        name: cleanName,
        get: () => item.async('blob')
      });
    }
    return out;
  }

  async function extractAsarEntries(blob, prefixBase = '') {
    if (!blob || blob.size < 20) return [];
    const headerHead = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const dv = new DataView(headerHead.buffer);
    const headerDataSize = dv.getUint32(4, true);
    const jsonSize = dv.getUint32(12, true);
    if (!jsonSize || 16 + jsonSize > blob.size || jsonSize > 32 * 1024 * 1024) {
      throw new Error('Invalid Electron ASAR archive header.');
    }
    const jsonBytes = new Uint8Array(await blob.slice(16, 16 + jsonSize).arrayBuffer());
    const meta = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));
    const dataBaseOffset = 8 + headerDataSize;
    const entries = [];
    const walk = (node, relPath) => {
      if (!node || typeof node !== 'object') return;
      if (node.files && typeof node.files === 'object') {
        for (const key of Object.keys(node.files)) {
          walk(node.files[key], relPath ? relPath + '/' + key : key);
        }
        return;
      }
      if (node.unpacked) return;
      const size = Number(node.size) || 0;
      const offset = Number(node.offset);
      if (!Number.isFinite(offset) || offset < 0) return;
      const start = dataBaseOffset + offset;
      const fullPath = norm((prefixBase ? prefixBase + '/' : '') + relPath);
      if (!fullPath) return;
      entries.push({
        name: fullPath,
        get: async () => blob.slice(start, start + size)
      });
    };
    walk(meta, '');
    return entries;
  }

  async function inflateZlib(bytes) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Browser DecompressionStream is unavailable for .rpa archives.');
    }
    const ds = new DecompressionStream('deflate');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  }

  // Minimal safe binary/text Python Pickle parser (Protocols 0-5) for Ren'Py .rpa file indexes
  function parsePythonPickle(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let pos = 0;
    const stack = [];
    const memo = new Map();
    const markToken = {};
    const utf8 = new TextDecoder('utf-8');
    const latin1 = new TextDecoder('latin1');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

    const readUint8 = () => u8[pos++];
    const readUint16 = () => { const v = dv.getUint16(pos, true); pos += 2; return v; };
    const readUint32 = () => { const v = dv.getUint32(pos, true); pos += 4; return v; };
    const readInt32 = () => { const v = dv.getInt32(pos, true); pos += 4; return v; };
    const readUint64 = () => {
      const lo = dv.getUint32(pos, true);
      const hi = dv.getUint32(pos + 4, true);
      pos += 8;
      return hi * 4294967296 + lo;
    };
    const readLine = () => {
      let end = pos;
      while (end < u8.length && u8[end] !== 0x0A) end++;
      const line = latin1.decode(u8.subarray(pos, end)).replace(/\r$/, '');
      pos = end + 1;
      return line;
    };
    const readSignedBigIntLE = n => {
      if (n <= 0) return 0;
      let val = 0n;
      for (let i = 0; i < n; i++) val |= BigInt(u8[pos + i]) << BigInt(i * 8);
      if (u8[pos + n - 1] & 0x80) val -= 1n << BigInt(n * 8);
      pos += n;
      const num = Number(val);
      return Number.isSafeInteger(num) ? num : val;
    };
    const popToMark = () => {
      const items = [];
      while (stack.length) {
        const v = stack.pop();
        if (v === markToken) break;
        items.push(v);
      }
      items.reverse();
      return items;
    };

    while (pos < u8.length) {
      const op = u8[pos++];
      switch (op) {
        case 0x80: pos += 1; break; // PROTO
        case 0x95: pos += 8; break; // FRAME
        case 0x2E: return stack.pop(); // STOP
        case 0x28: stack.push(markToken); break; // MARK
        case 0x7D: stack.push({}); break; // EMPTY_DICT
        case 0x5D: stack.push([]); break; // EMPTY_LIST
        case 0x29: stack.push([]); break; // EMPTY_TUPLE
        case 0x4E: stack.push(null); break; // NONE
        case 0x88: stack.push(true); break; // NEWTRUE
        case 0x89: stack.push(false); break; // NEWFALSE
        case 0x4B: stack.push(readUint8()); break; // BININT1
        case 0x4D: stack.push(readUint16()); break; // BININT2
        case 0x4A: stack.push(readInt32()); break; // BININT
        case 0x49: { const s = readLine(); stack.push(s === '01' ? true : s === '00' ? false : Number(s)); break; } // INT
        case 0x4C: { const s = readLine().replace(/L$/, ''); stack.push(Number(s)); break; } // LONG
        case 0x8A: { const n = readUint8(); stack.push(readSignedBigIntLE(n)); break; } // LONG1
        case 0x8B: { const n = readInt32(); stack.push(readSignedBigIntLE(n)); break; } // LONG4
        case 0x55: { const n = readUint8(); stack.push(latin1.decode(u8.subarray(pos, pos + n))); pos += n; break; } // SHORT_BINSTRING
        case 0x54: { const n = readUint32(); stack.push(latin1.decode(u8.subarray(pos, pos + n))); pos += n; break; } // BINSTRING
        case 0x8C: { const n = readUint8(); stack.push(utf8.decode(u8.subarray(pos, pos + n))); pos += n; break; } // SHORT_BINUNICODE
        case 0x58: { const n = readUint32(); stack.push(utf8.decode(u8.subarray(pos, pos + n))); pos += n; break; } // BINUNICODE
        case 0x8D: { const n = readUint64(); stack.push(utf8.decode(u8.subarray(pos, pos + n))); pos += n; break; } // BINUNICODE8
        case 0x43: { const n = readUint8(); stack.push(u8.slice(pos, pos + n)); pos += n; break; } // SHORT_BINBYTES
        case 0x42: { const n = readUint32(); stack.push(u8.slice(pos, pos + n)); pos += n; break; } // BINBYTES
        case 0x8E: { const n = readUint64(); stack.push(u8.slice(pos, pos + n)); pos += n; break; } // BINBYTES8
        case 0x56: stack.push(readLine()); break; // UNICODE
        case 0x53: { const s = readLine(); stack.push(s.replace(/^['"]|['"]$/g, '')); break; } // STRING
        case 0x85: { const a = stack.pop(); stack.push([a]); break; } // TUPLE1
        case 0x86: { const b = stack.pop(), a = stack.pop(); stack.push([a, b]); break; } // TUPLE2
        case 0x87: { const c = stack.pop(), b = stack.pop(), a = stack.pop(); stack.push([a, b, c]); break; } // TUPLE3
        case 0x74: stack.push(popToMark()); break; // TUPLE
        case 0x6C: stack.push(popToMark()); break; // LIST
        case 0x64: { // DICT
          const items = popToMark();
          const obj = {};
          for (let i = 0; i + 1 < items.length; i += 2) obj[String(items[i])] = items[i + 1];
          stack.push(obj);
          break;
        }
        case 0x73: { // SETITEM
          const val = stack.pop(), key = stack.pop(), target = stack[stack.length - 1];
          if (target && typeof target === 'object') target[String(key)] = val;
          break;
        }
        case 0x75: { // SETITEMS
          const items = popToMark(), target = stack[stack.length - 1];
          if (target && typeof target === 'object') {
            for (let i = 0; i + 1 < items.length; i += 2) target[String(items[i])] = items[i + 1];
          }
          break;
        }
        case 0x61: { // APPEND
          const val = stack.pop(), target = stack[stack.length - 1];
          if (Array.isArray(target)) target.push(val);
          break;
        }
        case 0x65: { // APPENDS
          const items = popToMark(), target = stack[stack.length - 1];
          if (Array.isArray(target)) target.push(...items);
          break;
        }
        case 0x71: memo.set(readUint8(), stack[stack.length - 1]); break; // BINPUT
        case 0x72: memo.set(readUint32(), stack[stack.length - 1]); break; // LONG_BINPUT
        case 0x94: memo.set(memo.size, stack[stack.length - 1]); break; // MEMOIZE
        case 0x68: stack.push(memo.get(readUint8())); break; // BINGET
        case 0x6A: stack.push(memo.get(readUint32())); break; // LONG_BINGET
        case 0x70: memo.set(readLine(), stack[stack.length - 1]); break; // PUT
        case 0x67: stack.push(memo.get(readLine())); break; // GET
        default:
          throw new Error('Unsupported pickle opcode 0x' + op.toString(16));
      }
    }
    return stack.pop();
  }

  async function extractRpaEntries(blob, prefixBase = '') {
    if (!blob || blob.size < 20) return [];
    const headerBytes = new Uint8Array(await blob.slice(0, Math.min(256, blob.size)).arrayBuffer());
    const nl = headerBytes.indexOf(0x0A);
    if (nl < 0) throw new Error('Invalid Ren\'Py RPA archive header.');
    const headerLine = new TextDecoder('ascii').decode(headerBytes.subarray(0, nl)).trim();
    const parts = headerLine.split(/\s+/);
    const sig = parts[0];
    if (!/^RPA-(?:2\.0|3\.0|3\.2)$/i.test(sig)) {
      throw new Error('Unsupported RPA version: ' + sig);
    }
    const indexOffset = parseInt(parts[1], 16);
    const keyBig = parts[2] ? BigInt('0x' + parts[2]) : 0n;
    if (!Number.isFinite(indexOffset) || indexOffset <= nl || indexOffset >= blob.size) {
      throw new Error('Corrupt RPA index offset.');
    }
    const compressedIndex = new Uint8Array(await blob.slice(indexOffset).arrayBuffer());
    const inflated = await inflateZlib(compressedIndex);
    const indexObj = parsePythonPickle(inflated);
    const out = [];
    const xorVal = raw => {
      const b = typeof raw === 'bigint' ? raw : BigInt(Math.trunc(Number(raw) || 0));
      return Number(b ^ keyBig);
    };
    for (const relPath of Object.keys(indexObj || {})) {
      const list = indexObj[relPath];
      if (!Array.isArray(list) || !list.length) continue;
      const entryTuple = list[0];
      const offset = xorVal(entryTuple[0]);
      const length = xorVal(entryTuple[1]);
      const rawPrefix = entryTuple[2] || '';
      const prefixBytes = typeof rawPrefix === 'string' && rawPrefix.length
        ? Uint8Array.from(rawPrefix, ch => ch.charCodeAt(0) & 0xFF)
        : rawPrefix instanceof Uint8Array && rawPrefix.length
          ? rawPrefix
          : null;
      const cleanName = norm((prefixBase ? prefixBase + '/' : '') + relPath);
      if (!cleanName || offset < 0 || length < 0) continue;
      out.push({
        name: cleanName,
        get: async () => {
          if (prefixBytes && prefixBytes.length) {
            const bodyLen = Math.max(0, length - prefixBytes.length);
            return new Blob([prefixBytes, blob.slice(offset, offset + bodyLen)]);
          }
          return blob.slice(offset, offset + length);
        }
      });
    }
    return out;
  }

  async function expandDesktopContainers(entries, { ensureJSZip, onProgress } = {}) {
    let working = entries.slice();
    const unpackedContainers = [];
    const exeInspections = [];
    const seenNames = new Set(working.map(e => norm(e.name).toLowerCase()));

    const mergeEntries = list => {
      for (const item of list) {
        const n = norm(item.name);
        if (!n) continue;
        const low = n.toLowerCase();
        if (!seenNames.has(low)) {
          seenNames.add(low);
          working.push({ name: n, get: item.get });
        }
      }
    };

    // 1. Unpack package.nw (NW.js archive), resources/app.asar (Electron), and Ren'Py .rpa archives
    for (let i = 0; i < working.length; i++) {
      const e = working[i];
      const clean = norm(e.name);
      const low = clean.toLowerCase();
      const dir = clean.includes('/') ? clean.slice(0, clean.lastIndexOf('/')) : '';

      if (/(?:^|\/)package\.nw$/i.test(low)) {
        try {
          if (typeof onProgress === 'function') onProgress('Unpacking NW.js package.nw…');
          const blob = await e.get();
          const unpacked = await extractZipOverlayEntries(blob, 0, ensureJSZip, dir);
          if (unpacked.length) {
            unpackedContainers.push('package.nw');
            mergeEntries(unpacked);
          }
        } catch (err) {}
      } else if (/\.asar$/i.test(low) && !/electron\.asar$/i.test(low)) {
        try {
          if (typeof onProgress === 'function') onProgress('Unpacking Electron app.asar…');
          const blob = await e.get();
          const baseDir = /(?:^|\/)resources\/[^/]+\.asar$/i.test(clean)
            ? clean.replace(/\/resources\/[^/]+\.asar$/i, '')
            : dir;
          const unpacked = await extractAsarEntries(blob, baseDir);
          if (unpacked.length) {
            unpackedContainers.push('app.asar');
            mergeEntries(unpacked);
          }
        } catch (err) {}
      } else if (/\.rpa$/i.test(low)) {
        try {
          if (typeof onProgress === 'function') onProgress('Unpacking Ren\'Py archive ' + clean.split('/').pop() + '…');
          const blob = await e.get();
          const unpacked = await extractRpaEntries(blob, dir);
          if (unpacked.length) {
            unpackedContainers.push(clean.split('/').pop());
            mergeEntries(unpacked);
          }
        } catch (err) {}
      }
    }

    // 2. If no HTML/RPGM/Ren'Py playable files exist yet, inspect .exe files for embedded NW.js/SFX ZIP overlays
    const hasHtmlOrScript = working.some(e => /\.(?:html?|rpy|rpyc)$/i.test(e.name));
    if (!hasHtmlOrScript) {
      const exes = working.filter(e => /\.exe$/i.test(e.name) && !/crashhandler|unins/i.test(e.name));
      for (const exeEntry of exes.slice(0, 4)) {
        try {
          const blob = await exeEntry.get();
          const info = await inspectExePayload(blob);
          exeInspections.push({ name: exeEntry.name, ...info });
          if (info.embeddedZipOffset >= 0) {
            if (typeof onProgress === 'function') onProgress('Extracting embedded runtime from ' + exeEntry.name.split('/').pop() + '…');
            const dir = exeEntry.name.includes('/') ? exeEntry.name.slice(0, exeEntry.name.lastIndexOf('/')) : '';
            const unpacked = await extractZipOverlayEntries(blob, info.embeddedZipOffset, ensureJSZip, dir);
            if (unpacked.length) {
              unpackedContainers.push(exeEntry.name.split('/').pop());
              mergeEntries(unpacked);
              break;
            }
          }
        } catch (err) {}
      }
    }

    return { entries: working, unpackedContainers, exeInspections };
  }

  // Injectable browser Node / NW.js / Electron shim for desktop RPG Maker MV/MZ, Tyrano, WebGAL, and NW.js VNs
  const DESKTOP_NODE_SHIM_FN = function (streamId) {
    if (window.__rtDesktopNodeShim) return;
    window.__rtDesktopNodeShim = true;

    const cleanPath = p => {
      const parts = [];
      String(p || '').replace(/\\/g, '/').replace(/^file:\/\//i, '').split('/').forEach(seg => {
        if (seg === '..') parts.pop();
        else if (seg && seg !== '.' && !/^[a-z]:$/i.test(seg)) parts.push(seg);
      });
      return parts.join('/');
    };
    const lsPrefix = 'rt-vfs:' + String(streamId || 'default') + ':';
    const vfsWrite = (key, data) => {
      try {
        localStorage.setItem(lsPrefix + key, typeof data === 'string' ? data : JSON.stringify(Array.from(new Uint8Array(data))));
      } catch (e) {}
    };
    const vfsRead = (key, encoding) => {
      try {
        const raw = localStorage.getItem(lsPrefix + key);
        if (raw === null) return null;
        if (encoding) return raw;
        return new TextEncoder().encode(raw);
      } catch (e) { return null; }
    };
    const syncLookup = rel => {
      try {
        const fn = window.parent?.__rtSyncGameLookup;
        if (typeof fn !== 'function') return null;
        const c = cleanPath(rel);
        let res = fn(streamId, c);
        if ((!res || res.status !== 200) && !/^www\//i.test(c)) {
          const alt = fn(streamId, 'www/' + c);
          if (alt && alt.status === 200) res = alt;
        }
        return (res && res.status === 200) ? res : null;
      } catch (e) { return null; }
    };

    const fsShim = {
      existsSync: p => {
        const c = cleanPath(p);
        if (!c || c === 'save' || c === 'www/save') return true;
        if (vfsRead(c, 'utf8') !== null) return true;
        return Boolean(syncLookup(c));
      },
      mkdirSync: () => {},
      readdirSync: dir => {
        const prefix = cleanPath(dir).replace(/\/$/, '');
        const out = new Set();
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith(lsPrefix)) {
              const rel = k.slice(lsPrefix.length);
              if (!prefix || rel.startsWith(prefix + '/')) {
                const rest = prefix ? rel.slice(prefix.length + 1) : rel;
                if (rest && !rest.includes('/')) out.add(rest);
              }
            }
          }
        } catch (e) {}
        return Array.from(out);
      },
      readFileSync: (p, opts) => {
        const c = cleanPath(p);
        const enc = typeof opts === 'string' ? opts : opts?.encoding;
        const localHit = vfsRead(c, enc);
        if (localHit !== null) return localHit;
        const hit = syncLookup(c);
        if (hit && hit.bytes) {
          const u8 = hit.bytes instanceof Uint8Array ? hit.bytes : new Uint8Array(hit.bytes);
          return enc ? new TextDecoder(enc === 'utf8' || enc === 'utf-8' ? 'utf-8' : 'utf-8').decode(u8) : u8;
        }
        try {
          const xhr = new XMLHttpRequest();
          xhr.open('GET', c, false);
          xhr.overrideMimeType(enc ? 'text/plain; charset=utf-8' : 'text/plain; charset=x-user-defined');
          xhr.send(null);
          if (xhr.status >= 200 && xhr.status < 300) {
            if (enc) return xhr.responseText;
            const txt = xhr.responseText || '';
            const arr = new Uint8Array(txt.length);
            for (let i = 0; i < txt.length; i++) arr[i] = txt.charCodeAt(i) & 0xFF;
            return arr;
          }
        } catch (e) {}
        throw Object.assign(new Error('ENOENT: ' + p), { code: 'ENOENT' });
      },
      writeFileSync: (p, data) => vfsWrite(cleanPath(p), data),
      unlinkSync: p => { try { localStorage.removeItem(lsPrefix + cleanPath(p)); } catch (e) {} },
      statSync: p => ({
        isFile: () => fsShim.existsSync(p),
        isDirectory: () => !/\.[a-z0-9]{1,6}$/i.test(String(p || '')),
        size: 0
      }),
      readFile: (p, opts, cb) => {
        const callback = typeof opts === 'function' ? opts : cb;
        try {
          const res = fsShim.readFileSync(p, typeof opts === 'function' ? undefined : opts);
          callback?.(null, res);
        } catch (err) { callback?.(err); }
      },
      writeFile: (p, d, opts, cb) => {
        const callback = typeof opts === 'function' ? opts : cb;
        try { fsShim.writeFileSync(p, d); callback?.(null); } catch (err) { callback?.(err); }
      },
      promises: {
        readFile: async (p, opts) => fsShim.readFileSync(p, opts),
        writeFile: async (p, d) => fsShim.writeFileSync(p, d),
        mkdir: async () => {},
        readdir: async dir => fsShim.readdirSync(dir)
      }
    };

    const pathShim = {
      sep: '/',
      join: (...args) => cleanPath(args.filter(Boolean).join('/')),
      resolve: (...args) => '/' + cleanPath(args.filter(Boolean).join('/')),
      dirname: p => { const c = cleanPath(p); const i = c.lastIndexOf('/'); return i < 0 ? '.' : c.slice(0, i); },
      basename: p => { const c = cleanPath(p); return c.slice(c.lastIndexOf('/') + 1); },
      extname: p => { const b = pathShim.basename(p); const i = b.lastIndexOf('.'); return i <= 0 ? '' : b.slice(i); },
      normalize: p => cleanPath(p)
    };

    const winObj = {
      x: 0, y: 0,
      width: window.innerWidth || 1280,
      height: window.innerHeight || 720,
      title: document.title || 'Game',
      show: () => {}, hide: () => {}, focus: () => {}, minimize: () => {}, maximize: () => {}, restore: () => {},
      enterFullscreen: () => { try { document.documentElement.requestFullscreen?.(); } catch (e) {} },
      leaveFullscreen: () => { try { document.exitFullscreen?.(); } catch (e) {} },
      toggleFullscreen: () => {},
      setResizable: () => {}, setMaximumSize: () => {}, setMinimumSize: () => {}, resizeTo: () => {}, moveTo: () => {},
      on: () => winObj, once: () => winObj, removeListener: () => winObj,
      close: () => {}, reload: () => location.reload()
    };

    const nwShim = {
      Window: { get: () => winObj },
      App: { dataPath: '/save', argv: [], fullArgv: [], manifest: { name: document.title || 'Game' }, clearCache: () => {} },
      Shell: { openExternal: () => {} },
      Screen: { Init: () => {}, screens: [] },
      Menu: function () { return { append: () => {}, popup: () => {} }; },
      MenuItem: function () { return {}; }
    };

    if (!window.global) window.global = window;
    if (!window.process) {
      window.process = {
        platform: 'win32',
        arch: 'x64',
        versions: { node: '18.0.0', nw: '0.72.0', 'node-webkit': '0.72.0' },
        env: {},
        argv: [],
        cwd: () => '/',
        mainModule: { filename: '/index.html' },
        nextTick: fn => Promise.resolve().then(fn),
        on: () => {}
      };
    }
    if (!window.Buffer) {
      window.Buffer = {
        from: (v, enc) => typeof v === 'string' ? new TextEncoder().encode(v) : new Uint8Array(v),
        isBuffer: v => v instanceof Uint8Array,
        alloc: n => new Uint8Array(n)
      };
    }
    if (!window.nw) window.nw = nwShim;
    if (typeof window.require !== 'function') {
      const modules = {
        fs: fsShim,
        'fs/promises': fsShim.promises,
        path: pathShim,
        os: { platform: () => 'win32', homedir: () => '/save', tmpdir: () => '/tmp', EOL: '\n' },
        'nw.gui': nwShim,
        electron: {
          ipcRenderer: { on: () => {}, send: () => {}, invoke: async () => null },
          shell: { openExternal: () => {} },
          remote: { getCurrentWindow: () => winObj, app: nwShim.App }
        }
      };
      window.require = id => {
        const key = String(id || '').replace(/^node:/, '');
        if (modules[key]) return modules[key];
        throw new Error('Cannot find module ' + id);
      };
    }
  };

  function hasRenpyDesktopProject(names) {
    const clean = (names || []).map(norm).filter(Boolean);
    const hasScript = clean.some(n => /(?:^|\/)game\/[^/]+\.(?:rpy|rpyc|rpa)$/i.test(n) || /(?:^|\/)[^/]+\.(?:rpa|rpyc)$/i.test(n));
    const hasWeb = clean.some(n => /(?:^|\/)(?:renpy\.wasm|renpy\.js|index\.html?)$/i.test(n));
    return hasScript && !hasWeb;
  }

  function buildRenpyRunnerHtml(entries, titleName) {
    const assetPaths = entries.map(e => norm(e.name)).filter(Boolean);
    const rpyFiles = assetPaths.filter(p => /\.rpy$/i.test(p) && !/\/renpy\//i.test(p));
    const rpycFiles = assetPaths.filter(p => /\.rpyc$/i.test(p) && !/\/renpy\//i.test(p));
    const imageFiles = assetPaths.filter(p => /\.(?:png|jpe?g|webp|gif|bmp|svg)$/i.test(p));
    const audioFiles = assetPaths.filter(p => /\.(?:ogg|mp3|wav|m4a|opus|flac|webm)$/i.test(p));
    const safeTitle = String(titleName || "Ren'Py Title").replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

    const pyAstExtractor = String.raw`
import zlib, pickle, struct, json

class StubNode:
    def __init__(self, *args, **kwargs):
        self._args = args
        self._state = kwargs
    def __setstate__(self, state):
        if isinstance(state, dict):
            self._state.update(state)
        elif isinstance(state, tuple) and len(state) == 2 and isinstance(state[1], dict):
            self._state.update(state[1])
        else:
            self._state['_raw'] = state

class SafeUnpickler(pickle.Unpickler):
    def find_class(self, module, name):
        full = f"{module}.{name}"
        if module == 'builtins' and name in ('set', 'frozenset', 'slice', 'complex', 'dict', 'list', 'tuple'):
            return getattr(__builtins__, name) if isinstance(__builtins__, dict) else __import__('builtins').__dict__[name]
        return type(f"Ast_{name}", (StubNode,), {'_cls': full})

def read_rpyc_bytes(raw):
    if raw[:10] == b'RENPY RPC2':
        pos = 10
        chunks = []
        while pos + 12 <= len(raw):
            slot, start, length = struct.unpack('<III', raw[pos:pos+12])
            pos += 12
            if slot == 0:
                break
            if start > 0 and length > 0 and start + length <= len(raw):
                chunks.append((slot, raw[start:start+length]))
        chunks.sort(key=lambda x: x[0])
        for slot, data in chunks:
            try:
                return zlib.decompress(data)
            except Exception:
                pass
    return zlib.decompress(raw)

def extract_stmts(node_list, out):
    if not isinstance(node_list, (list, tuple)):
        return
    for n in node_list:
        if not isinstance(n, StubNode):
            continue
        cls = getattr(type(n), '_cls', '')
        st = n._state
        kind = cls.split('.')[-1] if cls else ''
        if kind == 'Label':
            out.append({'t': 'label', 'name': st.get('name', '')})
            extract_stmts(st.get('block'), out)
        elif kind == 'Say':
            out.append({'t': 'say', 'who': st.get('who') or '', 'what': st.get('what') or ''})
        elif kind == 'Scene':
            ims = st.get('imspec')
            name = ' '.join(str(x) for x in ims[0]) if isinstance(ims, (list, tuple)) and ims else ''
            out.append({'t': 'scene', 'name': name})
        elif kind == 'Show':
            ims = st.get('imspec')
            name = ' '.join(str(x) for x in ims[0]) if isinstance(ims, (list, tuple)) and ims else ''
            at_list = [str(x) for x in (ims[2] or [])] if isinstance(ims, (list, tuple)) and len(ims) > 2 else []
            out.append({'t': 'show', 'name': name, 'at': ' '.join(at_list)})
        elif kind == 'Hide':
            ims = st.get('imspec')
            name = ' '.join(str(x) for x in ims[0]) if isinstance(ims, (list, tuple)) and ims else ''
            out.append({'t': 'hide', 'name': name})
        elif kind == 'Jump':
            out.append({'t': 'jump', 'target': str(st.get('target') or '')})
        elif kind == 'Call':
            out.append({'t': 'call', 'target': str(st.get('label') or st.get('target') or '')})
        elif kind == 'Return':
            out.append({'t': 'return'})
        elif kind == 'Menu':
            items = []
            for entry in (st.get('items') or []):
                if isinstance(entry, (list, tuple)) and len(entry) >= 3:
                    caption, cond, block = entry[0], entry[1], entry[2]
                    if block is not None:
                        sub = []
                        extract_stmts(block, sub)
                        items.append({'label': str(caption), 'cond': str(cond or 'True'), 'block': sub})
            out.append({'t': 'menu', 'items': items})
        elif kind == 'If':
            branches = []
            for cond, block in (st.get('entries') or []):
                sub = []
                extract_stmts(block, sub)
                branches.append({'cond': str(cond or 'True'), 'block': sub})
            out.append({'t': 'if', 'branches': branches})
        elif kind == 'Python':
            code_obj = st.get('code')
            src = code_obj._state.get('source', '') if isinstance(code_obj, StubNode) else ''
            out.append({'t': 'python', 'code': str(src or '')})
        elif kind == 'Define':
            code_obj = st.get('code')
            src = code_obj._state.get('source', '') if isinstance(code_obj, StubNode) else ''
            out.append({'t': 'define', 'varname': st.get('varname', ''), 'code': str(src or '')})
        elif kind == 'Default':
            code_obj = st.get('code')
            src = code_obj._state.get('source', '') if isinstance(code_obj, StubNode) else ''
            out.append({'t': 'default', 'varname': st.get('varname', ''), 'code': str(src or '')})
        elif kind == 'Image':
            img_name = ' '.join(str(x) for x in (st.get('imgname') or []))
            code_obj = st.get('code')
            src = code_obj._state.get('source', '') if isinstance(code_obj, StubNode) else ''
            out.append({'t': 'image', 'name': img_name, 'code': str(src or '')})
        elif kind == 'Init':
            extract_stmts(st.get('block'), out)
        elif 'block' in st:
            extract_stmts(st.get('block'), out)

def decode_rpyc(raw_bytes):
    decompressed = read_rpyc_bytes(bytes(raw_bytes))
    data, stmts = SafeUnpickler(io.BytesIO(decompressed), encoding='utf-8').load()
    out = []
    extract_stmts(stmts, out)
    return json.dumps(out)
`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>${safeTitle}</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#090b10;color:#f3f5fa;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;user-select:none;-webkit-user-select:none}
#vn-root{position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#090b10}
#vn-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#vn-stage{position:relative;width:100%;height:100%;overflow:hidden;background-size:cover;background-position:center;background-repeat:no-repeat;transition:background-image .25s ease}
#vn-sprites{position:absolute;inset:0;pointer-events:none;display:flex;align-items:flex-end;justify-content:center;padding-bottom:14vh}
.vn-sprite{max-height:86vh;max-width:65vw;object-fit:contain;transition:opacity .2s ease,transform .25s ease;filter:drop-shadow(0 8px 24px rgba(0,0,0,.45))}
.vn-sprite.pos-left{position:absolute;left:6%;bottom:12vh}
.vn-sprite.pos-right{position:absolute;right:6%;bottom:12vh}
.vn-sprite.pos-center,.vn-sprite.pos-truecenter{position:relative;margin:0 auto}
#vn-hud{position:absolute;top:max(10px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));display:flex;gap:8px;z-index:20}
.vn-btn{background:rgba(16,20,30,.82);color:#eef2ff;border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:8px 12px;font-size:13px;font-weight:600;cursor:pointer;backdrop-filter:blur(8px)}
.vn-btn.is-on{background:#3b82f6;border-color:#60a5fa}
#vn-choices{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;background:rgba(8,10,16,.46);z-index:18}
#vn-choices[hidden]{display:none}
.vn-choice{width:min(520px,90vw);padding:13px 18px;border-radius:12px;border:1px solid rgba(255,255,255,.22);background:rgba(18,24,38,.92);color:#fff;font-size:15px;font-weight:500;cursor:pointer;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.4)}
.vn-choice:active{transform:scale(.98);background:#2563eb}
#vn-box{position:absolute;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(920px,94vw);min-height:118px;background:linear-gradient(180deg,rgba(14,18,28,.88),rgba(10,13,22,.95));border:1px solid rgba(255,255,255,.18);border-radius:16px;padding:16px 20px 18px;z-index:15;box-shadow:0 16px 36px rgba(0,0,0,.55);cursor:pointer}
#vn-box[hidden]{display:none}
#vn-who{display:inline-block;margin-bottom:6px;padding:2px 10px;border-radius:8px;background:rgba(59,130,246,.22);color:#93c5fd;font-weight:700;font-size:15px}
#vn-who:empty{display:none}
#vn-text{font-size:clamp(15px,2.2vw,18px);line-height:1.52;white-space:pre-wrap}
#vn-next{position:absolute;right:16px;bottom:10px;font-size:12px;opacity:.65}
#vn-modal{position:absolute;inset:0;background:rgba(6,8,14,.88);z-index:30;display:flex;align-items:center;justify-content:center;padding:20px}
#vn-modal[hidden]{display:none}
.vn-panel{width:min(680px,94vw);max-height:84vh;overflow:auto;background:#121724;border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:18px}
.vn-panel h2{margin:0 0 12px;font-size:18px}
.vn-slots{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-top:12px}
.vn-slot{background:#1b2235;border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:10px;text-align:left;color:#fff;cursor:pointer}
#vn-loading{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#090b10;z-index:40;text-align:center;padding:24px}
#vn-loading[hidden]{display:none}
</style>
</head>
<body>
<div id="vn-root">
  <canvas id="vn-canvas" width="1280" height="720"></canvas>
  <div id="vn-stage">
    <div id="vn-sprites"></div>
    <div id="vn-hud">
      <button class="vn-btn" id="vn-btn-auto" type="button">Auto</button>
      <button class="vn-btn" id="vn-btn-skip" type="button">Skip</button>
      <button class="vn-btn" id="vn-btn-log" type="button">History</button>
      <button class="vn-btn" id="vn-btn-save" type="button">Save / Load</button>
    </div>
    <div id="vn-choices" hidden></div>
    <div id="vn-box"><div id="vn-who"></div><div id="vn-text"></div><span id="vn-next">Tap to continue ▸</span></div>
  </div>
  <div id="vn-modal" hidden><div class="vn-panel" id="vn-panel"></div></div>
  <div id="vn-loading"><strong style="font-size:18px">${safeTitle}</strong><span id="vn-status" style="opacity:.78;font-size:14px">Loading Ren'Py scripts &amp; assets…</span></div>
</div>
<script>
(() => {
  const RPY_FILES = ${JSON.stringify(rpyFiles)};
  const RPYC_FILES = ${JSON.stringify(rpycFiles)};
  const IMAGE_FILES = ${JSON.stringify(imageFiles)};
  const AUDIO_FILES = ${JSON.stringify(audioFiles)};
  const PY_EXTRACTOR = ${JSON.stringify(pyAstExtractor)};
  const SAVE_KEY = 'rt-renpy-saves:' + location.pathname;

  const statusEl = document.getElementById('vn-status');
  const loadingEl = document.getElementById('vn-loading');
  const stageEl = document.getElementById('vn-stage');
  const spritesEl = document.getElementById('vn-sprites');
  const boxEl = document.getElementById('vn-box');
  const whoEl = document.getElementById('vn-who');
  const textEl = document.getElementById('vn-text');
  const choicesEl = document.getElementById('vn-choices');
  const modalEl = document.getElementById('vn-modal');
  const panelEl = document.getElementById('vn-panel');
  const mirrorCanvas = document.getElementById('vn-canvas');
  const mirrorCtx = mirrorCanvas.getContext('2d');

  // Keep a lightweight canvas heartbeat so host WebGL2/SVG upscalers stay synchronized
  let activeBgImg = null;
  function paintCanvasFrame() {
    mirrorCtx.fillStyle = '#090b10';
    mirrorCtx.fillRect(0, 0, mirrorCanvas.width, mirrorCanvas.height);
    if (activeBgImg && activeBgImg.complete && activeBgImg.naturalWidth) {
      mirrorCtx.drawImage(activeBgImg, 0, 0, mirrorCanvas.width, mirrorCanvas.height);
    }
  }

  const imageMap = new Map();
  const normalizeAssetKey = s => String(s || '').toLowerCase().replace(/\\.[a-z0-9]+$/i, '').replace(/^(?:game\\/)?(?:images\\/)?/, '').replace(/[\\/_-]+/g, ' ').trim();
  IMAGE_FILES.forEach(p => {
    imageMap.set(p.toLowerCase(), p);
    imageMap.set(normalizeAssetKey(p), p);
    const fileBase = p.split('/').pop().replace(/\\.[a-z0-9]+$/i, '').toLowerCase();
    if (!imageMap.has(fileBase)) imageMap.set(fileBase, p);
  });
  const audioMap = new Map();
  AUDIO_FILES.forEach(p => {
    audioMap.set(p.toLowerCase(), p);
    audioMap.set(p.split('/').pop().toLowerCase(), p);
    const noExt = p.replace(/^(?:game\\/)?(?:audio\\/)?/i, '').toLowerCase();
    audioMap.set(noExt, p);
  });

  function findImage(name) {
    if (!name) return '';
    const clean = String(name).trim().replace(/^["']|["']$/g, '').toLowerCase();
    if (imageMap.has(clean)) return imageMap.get(clean);
    const k = normalizeAssetKey(clean);
    if (imageMap.has(k)) return imageMap.get(k);
    for (const p of IMAGE_FILES) {
      if (normalizeAssetKey(p).includes(k)) return p;
    }
    return '';
  }
  function findAudio(name) {
    if (!name) return '';
    const clean = String(name).trim().replace(/^["']|["']$/g, '').toLowerCase();
    if (audioMap.has(clean)) return audioMap.get(clean);
    for (const p of AUDIO_FILES) {
      if (p.toLowerCase().endsWith('/' + clean) || p.toLowerCase() === clean) return p;
    }
    return '';
  }

  function parseRpyText(text) {
    const lines = String(text || '').replace(/\\r\\n/g, '\\n').split('\\n');
    const parseBlock = (startIdx, baseIndent) => {
      const stmts = [];
      let i = startIdx;
      while (i < lines.length) {
        const raw = lines[i];
        const stripped = raw.trim();
        if (!stripped || stripped.startsWith('#')) { i++; continue; }
        const indent = raw.search(/\\S/);
        if (indent < baseIndent) break;
        if (indent > baseIndent) { i++; continue; }

        let m;
        if ((m = stripped.match(/^label\\s+([\\w.]+)\\s*:/))) {
          const [blk, next] = parseBlock(i + 1, indent + 1);
          stmts.push({ t: 'label', name: m[1], block: blk });
          i = next; continue;
        }
        if ((m = stripped.match(/^define\\s+([^=]+?)\\s*=\\s*(.+)$/))) {
          stmts.push({ t: 'define', varname: m[1].trim(), expr: m[2].trim() });
          i++; continue;
        }
        if ((m = stripped.match(/^default\\s+([^=]+?)\\s*=\\s*(.+)$/))) {
          stmts.push({ t: 'default', varname: m[1].trim(), expr: m[2].trim() });
          i++; continue;
        }
        if ((m = stripped.match(/^image\\s+(.+?)\\s*=\\s*(.+)$/))) {
          stmts.push({ t: 'image', name: m[1].trim(), expr: m[2].trim() });
          i++; continue;
        }
        if ((m = stripped.match(/^scene\\s+([^:\\n]+?)(?:\\s+with\\s+.+)?$/))) {
          stmts.push({ t: 'scene', name: m[1].trim() });
          i++; continue;
        }
        if ((m = stripped.match(/^show\\s+([^:\\n]+?)(?:\\s+at\\s+([^\\s]+))?(?:\\s+with\\s+.+)?$/))) {
          stmts.push({ t: 'show', name: m[1].trim(), at: m[2] || 'center' });
          i++; continue;
        }
        if ((m = stripped.match(/^hide\\s+([^:\\n]+?)(?:\\s+with\\s+.+)?$/))) {
          stmts.push({ t: 'hide', name: m[1].trim() });
          i++; continue;
        }
        if ((m = stripped.match(/^play\\s+(music|sound|voice)\\s+["']?([^"']+?)["']?(?:\\s|$)/))) {
          stmts.push({ t: 'play', channel: m[1], file: m[2].trim() });
          i++; continue;
        }
        if ((m = stripped.match(/^stop\\s+(music|sound|voice)/))) {
          stmts.push({ t: 'stop', channel: m[1] });
          i++; continue;
        }
        if ((m = stripped.match(/^jump\\s+([\\w.]+)/))) {
          stmts.push({ t: 'jump', target: m[1] });
          i++; continue;
        }
        if ((m = stripped.match(/^call\\s+([\\w.]+)/))) {
          stmts.push({ t: 'call', target: m[1] });
          i++; continue;
        }
        if (/^return\\b/.test(stripped)) {
          stmts.push({ t: 'return' });
          i++; continue;
        }
        if (/^menu\\s*:/.test(stripped)) {
          const items = [];
          let j = i + 1;
          while (j < lines.length) {
            const cRaw = lines[j], cTrim = cRaw.trim();
            if (!cTrim || cTrim.startsWith('#')) { j++; continue; }
            const cIndent = cRaw.search(/\\S/);
            if (cIndent <= indent) break;
            const cm = cTrim.match(/^"((?:[^"\\\\]|\\\\.)*)"(?:\\s+if\\s+(.+?))?\\s*:/);
            if (cm) {
              const [cBlk, cNext] = parseBlock(j + 1, cIndent + 1);
              items.push({ label: cm[1].replace(/\\\\"/g, '"'), cond: cm[2] || 'True', block: cBlk });
              j = cNext; continue;
            }
            j++;
          }
          stmts.push({ t: 'menu', items });
          i = j; continue;
        }
        if ((m = stripped.match(/^if\\s+(.+?)\\s*:/))) {
          const branches = [];
          let [b0, next] = parseBlock(i + 1, indent + 1);
          branches.push({ cond: m[1], block: b0 });
          i = next;
          while (i < lines.length) {
            const nRaw = lines[i], nTrim = nRaw.trim();
            if (!nTrim || nTrim.startsWith('#')) { i++; continue; }
            if (nRaw.search(/\\S/) !== indent) break;
            const em = nTrim.match(/^elif\\s+(.+?)\\s*:/);
            if (em) {
              const [eb, enext] = parseBlock(i + 1, indent + 1);
              branches.push({ cond: em[1], block: eb });
              i = enext; continue;
            }
            if (/^else\\s*:/.test(nTrim)) {
              const [eb, enext] = parseBlock(i + 1, indent + 1);
              branches.push({ cond: 'True', block: eb });
              i = enext; continue;
            }
            break;
          }
          stmts.push({ t: 'if', branches });
          continue;
        }
        if (stripped.startsWith('$ ')) {
          stmts.push({ t: 'python', code: stripped.slice(2).trim() });
          i++; continue;
        }
        if ((m = stripped.match(/^([A-Za-z_][\\w.]*)\\s+"((?:[^"\\\\]|\\\\.)*)"/))) {
          stmts.push({ t: 'say', who: m[1], what: m[2].replace(/\\\\"/g, '"').replace(/\\\\n/g, '\\n') });
          i++; continue;
        }
        if ((m = stripped.match(/^"((?:[^"\\\\]|\\\\.)*)"/))) {
          stmts.push({ t: 'say', who: '', what: m[1].replace(/\\\\"/g, '"').replace(/\\\\n/g, '\\n') });
          i++; continue;
        }
        i++;
      }
      return [stmts, i];
    };
    return parseBlock(0, 0)[0];
  }

  async function boot() {
    const program = [];
    const rpyByBase = new Set(RPY_FILES.map(p => p.toLowerCase()));
    const onlyRpyc = RPYC_FILES.filter(p => !rpyByBase.has(p.replace(/c$/i, '').toLowerCase()));

    for (const rpy of RPY_FILES) {
      statusEl.textContent = 'Parsing ' + rpy.split('/').pop() + '…';
      try {
        const res = await fetch(rpy);
        if (res.ok) program.push(...parseRpyText(await res.text()));
      } catch (e) {}
    }

    if (onlyRpyc.length) {
      statusEl.textContent = 'Starting Python AST decoder for compiled .rpyc scripts…';
      const pyScript = document.createElement('script');
      pyScript.src = new URL('/runtime/pyodide/pyodide.js', location.origin).href;
      await new Promise((resolve, reject) => {
        pyScript.onload = resolve;
        pyScript.onerror = () => reject(new Error('Could not load local Pyodide runtime.'));
        document.head.appendChild(pyScript);
      });
      const pyodide = await window.loadPyodide({ indexURL: new URL('/runtime/pyodide/', location.origin).href });
      await pyodide.runPythonAsync('import io\\n' + PY_EXTRACTOR);
      const decodeFn = pyodide.globals.get('decode_rpyc');
      for (const rpyc of onlyRpyc) {
        statusEl.textContent = 'Decoding ' + rpyc.split('/').pop() + '…';
        try {
          const res = await fetch(rpyc);
          if (!res.ok) continue;
          const bytes = new Uint8Array(await res.arrayBuffer());
          const astJson = decodeFn(bytes);
          const parsed = JSON.parse(astJson);
          if (Array.isArray(parsed)) program.push(...parsed);
        } catch (err) {}
      }
    }

    // Flatten labels & build instruction tape
    const labels = new Map();
    const tape = [];
    const chars = new Map();
    const vars = {};
    const customImages = new Map();
    const history = [];

    const evalCond = cond => {
      const c = String(cond || 'True').trim();
      if (!c || c === 'True') return true;
      if (c === 'False') return false;
      try {
        const jsExpr = c.replace(/\\band\\b/g, '&&').replace(/\\bor\\b/g, '||').replace(/\\bnot\\b/g, '!').replace(/\\bTrue\\b/g, 'true').replace(/\\bFalse\\b/g, 'false');
        return Boolean(new Function(...Object.keys(vars), 'return (' + jsExpr + ');')(...Object.values(vars)));
      } catch (e) { return true; }
    };

    const runInlineExpr = code => {
      const c = String(code || '').trim();
      if (!c) return;
      const m = c.match(/^([A-Za-z_]\\w*)\\s*(\\+=|-=|\\*=|=)\\s*(.+)$/);
      if (m) {
        const [, k, op, rhs] = m;
        try {
          const val = new Function(...Object.keys(vars), 'return (' + rhs.replace(/\\bTrue\\b/g, 'true').replace(/\\bFalse\\b/g, 'false') + ');')(...Object.values(vars));
          if (op === '=') vars[k] = val;
          else if (op === '+=') vars[k] = (Number(vars[k]) || 0) + Number(val);
          else if (op === '-=') vars[k] = (Number(vars[k]) || 0) - Number(val);
          else if (op === '*=') vars[k] = (Number(vars[k]) || 0) * Number(val);
        } catch (e) {}
      }
    };

    const compileNodes = nodes => {
      for (const n of nodes || []) {
        if (!n) continue;
        if (n.t === 'define' || n.t === 'default') {
          const src = n.expr || n.code || '';
          const cm = src.match(/Character\\(\\s*["']([^"']*)["'](?:.*?color\\s*=\\s*["']([^"']+)["'])?/i);
          if (cm && n.varname) chars.set(n.varname, { name: cm[1], color: cm[2] || '#93c5fd' });
          else if (n.varname && src) runInlineExpr(n.varname + ' = ' + src);
          continue;
        }
        if (n.t === 'image') {
          const pathMatch = (n.expr || n.code || '').match(/["']([^"']+\\.(?:png|jpe?g|webp|gif))["']/i);
          if (n.name && pathMatch) customImages.set(n.name.toLowerCase(), pathMatch[1]);
          continue;
        }
        if (n.t === 'label') {
          labels.set(n.name, tape.length);
          if (n.block) compileNodes(n.block);
          continue;
        }
        if (n.t === 'if') {
          const endJumps = [];
          for (const br of n.branches || []) {
            const branchIdx = tape.length;
            tape.push({ t: '_jfalse', cond: br.cond, to: -1 });
            compileNodes(br.block);
            const jumpOut = tape.length;
            tape.push({ t: '_jmp', to: -1 });
            endJumps.push(jumpOut);
            tape[branchIdx].to = tape.length;
          }
          for (const j of endJumps) tape[j].to = tape.length;
          continue;
        }
        tape.push(n);
      }
    };
    compileNodes(program);

    let pc = labels.has('start') ? labels.get('start') : 0;
    const callStack = [];
    const activeSprites = new Map();
    let currentScene = '';
    const audioMusic = new Audio(); audioMusic.loop = true;
    const audioSfx = new Audio();
    let autoTimer = null, skipMode = false, waitingChoice = false;

    const interpolate = txt => String(txt || '').replace(/\\[(\\w+)\\]/g, (_, k) => k in vars ? String(vars[k]) : '[' + k + ']').replace(/\\{[^}]+\\}/g, '');

    const renderScene = name => {
      currentScene = name;
      const mapped = customImages.get(String(name).toLowerCase()) || findImage(name);
      if (mapped) {
        stageEl.style.backgroundImage = 'url("' + mapped + '")';
        const img = new Image(); img.onload = paintCanvasFrame; img.src = mapped; activeBgImg = img;
      } else {
        stageEl.style.backgroundImage = 'none';
        stageEl.style.backgroundColor = /^#[0-9a-f]{3,8}$/i.test(name) ? name : '#0b0f18';
        activeBgImg = null; paintCanvasFrame();
      }
    };

    const renderSprites = () => {
      spritesEl.replaceChildren();
      activeSprites.forEach(({ src, at }, key) => {
        if (!src) return;
        const img = document.createElement('img');
        img.src = src;
        img.alt = key;
        img.className = 'vn-sprite pos-' + (at || 'center');
        spritesEl.appendChild(img);
      });
    };

    const snapshot = () => ({ pc, callStack: callStack.slice(), vars: { ...vars }, scene: currentScene, sprites: Array.from(activeSprites.entries()), time: new Date().toLocaleString() });
    const restoreSnapshot = snap => {
      if (!snap) return;
      pc = snap.pc || 0;
      callStack.length = 0; callStack.push(...(snap.callStack || []));
      Object.keys(vars).forEach(k => delete vars[k]);
      Object.assign(vars, snap.vars || {});
      activeSprites.clear();
      (snap.sprites || []).forEach(([k, v]) => activeSprites.set(k, v));
      if (snap.scene) renderScene(snap.scene);
      renderSprites();
      waitingChoice = false; choicesEl.hidden = true; modalEl.hidden = true;
      step();
    };

    function step() {
      clearTimeout(autoTimer);
      if (waitingChoice) return;
      let guard = 0;
      while (pc < tape.length && guard++ < 500) {
        const inst = tape[pc++];
        if (!inst) continue;
        if (inst.t === '_jmp') { pc = inst.to; continue; }
        if (inst.t === '_jfalse') { if (!evalCond(inst.cond)) pc = inst.to; continue; }
        if (inst.t === 'jump') { if (labels.has(inst.target)) pc = labels.get(inst.target); continue; }
        if (inst.t === 'call') { callStack.push(pc); if (labels.has(inst.target)) pc = labels.get(inst.target); continue; }
        if (inst.t === 'return') { if (callStack.length) pc = callStack.pop(); else pc = tape.length; continue; }
        if (inst.t === 'python') { runInlineExpr(inst.code); continue; }
        if (inst.t === 'scene') { activeSprites.clear(); renderScene(inst.name); renderSprites(); continue; }
        if (inst.t === 'show') {
          const tag = String(inst.name || '').split(/\\s+/)[0];
          const mapped = customImages.get(String(inst.name).toLowerCase()) || findImage(inst.name) || findImage(tag);
          activeSprites.set(tag, { src: mapped, at: inst.at || 'center' });
          renderSprites(); continue;
        }
        if (inst.t === 'hide') { activeSprites.delete(String(inst.name || '').split(/\\s+/)[0]); renderSprites(); continue; }
        if (inst.t === 'play') {
          const url = findAudio(inst.file);
          if (url) {
            const el = inst.channel === 'music' ? audioMusic : audioSfx;
            el.src = url; el.play().catch(() => {});
          }
          continue;
        }
        if (inst.t === 'stop') { if (inst.channel === 'music') audioMusic.pause(); else audioSfx.pause(); continue; }
        if (inst.t === 'menu') {
          const valid = (inst.items || []).filter(it => evalCond(it.cond));
          if (!valid.length) continue;
          waitingChoice = true; skipMode = false;
          choicesEl.replaceChildren(...valid.map(it => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'vn-choice'; b.textContent = interpolate(it.label);
            b.onclick = e => {
              e.stopPropagation();
              waitingChoice = false; choicesEl.hidden = true;
              const retPc = pc;
              const subEnd = tape.length;
              compileNodes(it.block || []);
              tape.push({ t: '_jmp', to: retPc });
              pc = subEnd;
              step();
            };
            return b;
          }));
          choicesEl.hidden = false;
          return;
        }
        if (inst.t === 'say') {
          const ch = chars.get(inst.who);
          const speaker = ch ? ch.name : (inst.who || '');
          const line = interpolate(inst.what);
          whoEl.textContent = speaker;
          whoEl.style.color = ch?.color || '#93c5fd';
          textEl.textContent = line;
          boxEl.hidden = false;
          history.push((speaker ? speaker + ': ' : '') + line);
          if (history.length > 80) history.shift();
          if (skipMode) autoTimer = setTimeout(step, 70);
          else if (document.getElementById('vn-btn-auto').classList.contains('is-on')) autoTimer = setTimeout(step, 2400);
          return;
        }
      }
      if (pc >= tape.length) {
        whoEl.textContent = '';
        textEl.textContent = tape.length
          ? 'End of script reached. Tap Save / Load to restart or load a slot.'
          : 'No playable dialogue statements were found in this Ren\\'Py script folder.';
      }
    }

    boxEl.addEventListener('click', () => { if (!waitingChoice && modalEl.hidden) step(); });
    window.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') && !waitingChoice && modalEl.hidden) step(); });
    document.getElementById('vn-btn-auto').onclick = e => { e.stopPropagation(); e.currentTarget.classList.toggle('is-on'); if (e.currentTarget.classList.contains('is-on') && !waitingChoice) step(); };
    document.getElementById('vn-btn-skip').onclick = e => { e.stopPropagation(); skipMode = !skipMode; e.currentTarget.classList.toggle('is-on', skipMode); if (skipMode && !waitingChoice) step(); };
    document.getElementById('vn-btn-log').onclick = e => {
      e.stopPropagation();
      panelEl.replaceChildren();
      const h2 = document.createElement('h2'); h2.textContent = 'Dialogue History';
      const list = document.createElement('div');
      list.style.cssText = 'display:flex;flex-direction:column;gap:8px;font-size:14px';
      if (!history.length) {
        const empty = document.createElement('div'); empty.textContent = 'No lines yet.';
        list.appendChild(empty);
      } else {
        history.forEach(l => {
          const row = document.createElement('div');
          row.style.cssText = 'padding:8px;background:#1a2030;border-radius:8px';
          row.textContent = l;
          list.appendChild(row);
        });
      }
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button'; closeBtn.className = 'vn-btn'; closeBtn.textContent = 'Close';
      closeBtn.style.marginTop = '14px';
      closeBtn.onclick = () => { modalEl.hidden = true; };
      panelEl.append(h2, list, closeBtn);
      modalEl.hidden = false;
    };
    const openSaveModal = () => {
      let slots = {};
      try { slots = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch (err) {}
      panelEl.replaceChildren();
      const h2 = document.createElement('h2'); h2.textContent = 'Save & Load Slots';
      const grid = document.createElement('div'); grid.className = 'vn-slots';
      [1, 2, 3, 4, 5, 6].forEach(n => {
        const s = slots['s' + n];
        const card = document.createElement('div'); card.className = 'vn-slot';
        const title = document.createElement('strong'); title.textContent = 'Slot ' + n;
        const meta = document.createElement('div');
        meta.style.cssText = 'font-size:12px;opacity:.7;margin:4px 0 8px';
        meta.textContent = s ? s.time : 'Empty';
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button'; saveBtn.className = 'vn-btn'; saveBtn.textContent = 'Save';
        saveBtn.onclick = () => {
          slots['s' + n] = snapshot();
          try { localStorage.setItem(SAVE_KEY, JSON.stringify(slots)); } catch (err) {}
          openSaveModal();
        };
        card.append(title, meta, saveBtn);
        if (s) {
          const loadBtn = document.createElement('button');
          loadBtn.type = 'button'; loadBtn.className = 'vn-btn'; loadBtn.textContent = 'Load';
          loadBtn.style.marginLeft = '6px';
          loadBtn.onclick = () => restoreSnapshot(slots['s' + n]);
          card.appendChild(loadBtn);
        }
        grid.appendChild(card);
      });
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button'; closeBtn.className = 'vn-btn'; closeBtn.textContent = 'Close';
      closeBtn.style.marginTop = '14px';
      closeBtn.onclick = () => { modalEl.hidden = true; };
      panelEl.append(h2, grid, closeBtn);
      modalEl.hidden = false;
    };
    document.getElementById('vn-btn-save').onclick = e => {
      e.stopPropagation();
      openSaveModal();
    };
    modalEl.onclick = e => { if (e.target === modalEl) modalEl.hidden = true; };

    loadingEl.hidden = true;
    paintCanvasFrame();
    step();
  }

  boot().catch(err => {
    statusEl.textContent = 'Ren\\'Py runtime error: ' + (err?.message || err);
  });
})();
</script>
</body>
</html>`;
  }

  function prepareRenpyDesktopEntries(entries, titleName) {
    const clean = entries.map(e => ({ name: norm(e.name), get: e.get })).filter(e => e.name);
    const htmlStr = buildRenpyRunnerHtml(clean, titleName);
    const indexPath = '__rt_renpy_index.html';
    return {
      index: indexPath,
      entries: [
        { name: indexPath, get: async () => new Blob([htmlStr], { type: 'text/html' }) },
        ...clean
      ]
    };
  }

  window.__retrotitlesDesktopRunner = {
    inspectExePayload,
    extractZipOverlayEntries,
    extractAsarEntries,
    parsePythonPickle,
    extractRpaEntries,
    expandDesktopContainers,
    hasRenpyDesktopProject,
    prepareRenpyDesktopEntries,
    DESKTOP_NODE_SHIM_FN
  };
})();
