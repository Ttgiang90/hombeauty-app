import { receivables } from "./receivables.js";
import { rankStores, requestRankState } from "./rank-settings.js";
/**
 * HÔM BEAUTY APP
 * Customer Service - V0.3.1
 */

import { shiftDay } from "./report-period.js";
import { isProfileVisit, profileRank, serviceMatches, addProfileTransaction } from "./ranks.js";
import { guarded, openDB, writeFailure } from "../db.js";

import {
  nextRevision,
  operationKey,
  createId,
  today,
  now, formatMoney,
  normalizeText
} from "../utils.js";

import {
  ValidationError, validateAccountName, validatePhone,
  validateId,
  validateRequiredText,
  validateOptionalText,
  validateBoolean,
  validateEnum
} from "../validation.js";

export const CUSTOMER_CHANNELS = Object.freeze([
  { type: "zalo", label: "Zalo" },
  { type: "facebook", label: "Facebook" },
  { type: "phone", label: "Điện thoại" },
  { type: "other", label: "Khác" }
]);

const CHANNEL_TYPES =
  CUSTOMER_CHANNELS.map(row => row.type);

function fail(message) {
  throw new ValidationError(message);
}

/* CHANNEL VALIDATION */

export function validateChannels(value, name) {
  if (!Array.isArray(value)) {
    fail("Kênh chăm sóc không hợp lệ");
  }

  const seen = new Set();

  return value.map(channel => {
    if (!channel || typeof channel !== "object") {
      fail("Kênh chăm sóc không hợp lệ");
    }

    const type = validateEnum(
      channel.type,
      CHANNEL_TYPES,
      "Kênh chăm sóc"
    );

    if (seen.has(type)) {
      fail("Kênh chăm sóc bị trùng");
    }

    seen.add(type);

    const accountName = validateAccountName(channel.accountName);

    return {
      type,

      accountName:
        accountName === name
          ? ""
          : accountName
    };
  });
}

/* CUSTOMER VALIDATION */

export function validateReminder(value) {
  if (typeof value !== "string" || /[\r\n\u0085\u2028\u2029]/.test(value)) {
    fail("Gợi nhớ chỉ được nhập một dòng");
  }
  return validateOptionalText(value, "Gợi nhớ", 80);
}

function buildCustomer(input, previous) {
  const timestamp = nextRevision(previous);

  const name = validateRequiredText(
    input.name ?? previous?.name,
    "Tên khách hàng",
    200
  );

  const phone = validatePhone(input.phone ?? previous?.phone ?? "");

  const reminder = validateReminder(input.reminder === undefined ? previous?.reminder ?? "" : input.reminder);

  // Do not reformat an untouched imported note on an unrelated edit.
  const rawNote = input.note ?? previous?.note ?? "";
  const trimmedNote = validateOptionalText(rawNote, "Ghi chú chung", 5000);
  const note = rawNote === previous?.note ? rawNote : trimmedNote;

  const isKnownCustomer = validateBoolean(
    input.isKnownCustomer ??
    previous?.isKnownCustomer ??
    false,
    "Khách quen"
  );

  const faceRegistered = validateBoolean(input.faceRegistered === undefined
    ? previous?.faceRegistered ?? false : input.faceRegistered, "Đăng ký nhận diện khuôn mặt");

  const channels = validateChannels(
    input.channels ??
    previous?.channels ??
    [],
    name
  );

  return {
    ...previous,

    id: previous?.id ?? operationKey(input),

    name,
    phone,
    isKnownCustomer,
    // Keep unmarked legacy profiles and their audit copies the same size.
    ...(faceRegistered || previous?.faceRegistered ? { faceRegistered } : {}),
    channels,
    ...(reminder || previous?.reminder !== undefined ? { reminder } : {}),
    note,

    createdAt:
      previous?.createdAt ?? timestamp,

    updatedAt: timestamp,
    deletedAt: null
  };
}

/* SEARCH */

function digits(value = "") {
  return String(value).replace(/\D/g, "");
}

export function matchesCustomer(
  customer,
  keyword = ""
) {
  const key = normalizeText(keyword);

  if (!key) return true;

  const fields = [
    customer.name,
    customer.phone,
    customer.reminder,

    ...(customer.channels || [])
      .map(row => row.accountName)
  ];

  const searchable = fields.map(value => normalizeText(value || ""));
  if (key.split(/\s+/).every(word => searchable.some(value => value.includes(word)))) return true;

  if (/^[\d\s+().-]+$/.test(key)) {
    const phoneKey = digits(key);

    if (
      phoneKey &&
      digits(customer.phone)
        .includes(phoneKey)
    ) {
      return true;
    }
  }

  return false;
}

export const serviceKey = item => JSON.stringify([item.serviceId, item.variantId ?? null]);

function newerVisit(row, prev) {
  return !prev || row.businessDate > prev.businessDate ||
    (row.businessDate === prev.businessDate &&
      (row.createdAt > prev.createdAt || (row.createdAt === prev.createdAt && row.id < prev.id)));
}

// Reuse a single directory snapshot while typing or changing filters.
export function filterCustomers(rows, { keyword, channel, sortBy, knownOnly, rank, owing }) {
  const phone = /^[+().\d\s-]+$/.test(keyword) && digits(keyword);
  const regularGroup = knownOnly || rank === "regular";
  const exactRank = rank === "regular" ? null : rank;
  return rows.filter(row =>
    (!owing || row.debt) &&
    (!regularGroup || ["regular", "loyal", "vip"].includes(row.rank)) &&
    (!exactRank || (row.rank ?? "unranked") === exactRank) &&
    (!channel || row.channels?.some(item => item.type === channel)) &&
    matchesCustomer(row, keyword)
  ).sort((a, b) => {
    if (sortBy==="debt" && a.debt!==b.debt) return (a.debt??0n)>(b.debt??0n) ? -1 : 1;
    if (sortBy === "spent" && a.totalSpent !== b.totalSpent) {
      return a.totalSpent > b.totalSpent ? -1 : 1;
    }
    if (sortBy === "visits" && a.visitCount !== b.visitCount) return b.visitCount - a.visitCount;
    if (phone) {
      const priority = Number(digits(b.phone) === phone) - Number(digits(a.phone) === phone);
      if (priority) return priority;
    }
    if (sortBy === "recent") {
      const dateOrder = (b.lastVisitDate || "").localeCompare(a.lastVisitDate || "");
      if (dateOrder) return dateOrder;
    }
    return a.name.localeCompare(b.name, "vi") || a.id.localeCompare(b.id);
  });
}

/* CUSTOMER SERVICE */

export function createCustomerService(
  databaseProvider = openDB
) {
  /* CREATE OR UPDATE */

  async function saveCustomer(input) {
    if (!input || typeof input !== "object") {
      fail("Hồ sơ khách hàng không hợp lệ");
    }

    const id = validateId(
      input.id,
      "Mã khách hàng",
      true
    );

    const db = await databaseProvider();

    return new Promise((resolve, reject) => {
      const tx = guarded(db, ["customers", "auditLogs"], "readwrite", reject);

      const store =
        tx.objectStore("customers");

      let result;
      let failure;

      tx.oncomplete = () => resolve(result);

      tx.onabort = () => reject(
        failure ||
        tx.error ||
        new Error("Không thể lưu khách hàng")
      );

      function save(previous) {
        try {
          if (id && !previous) {
            fail("Không tìm thấy khách hàng");
          }

          if (previous?.deletedAt) {
            fail("Hồ sơ không còn hoạt động");
          }

          if (
            previous &&
            previous.updatedAt !==
              input.expectedUpdatedAt
          ) {
            fail(
              "Hồ sơ đã thay đổi. " +
              "Vui lòng tải lại."
            );
          }

          result = buildCustomer(
            input,
            previous
          );

          if (previous) {
            store.put(result);
          } else {
            store.add(result);
          }

          tx.objectStore("auditLogs").add({
            id: createId(),
            entityType: "customer",
            entityId: result.id,

            action: previous
              ? "update"
              : "create",

            before: previous ?? null,
            after: result,

            createdAt: now()
          });

        } catch (error) {
          failure = writeFailure(error);
          tx.abort();
        }
      }

      function checkPhone(previous) {
        const key = value => digits(value).replace(/^84(?=\d{9,10}$)/, "0");
        const phone = key(input.phone);
        if (!phone || phone === key(previous?.phone)) return save(previous);
        // Historic phones retain their formatting. Compare index keys under
        // the write lock and only read profiles with matching digits.
        const request = store.index("phone").openKeyCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return save(previous);
          if (cursor.primaryKey === id || key(cursor.key) !== phone) return cursor.continue();
          store.get(cursor.primaryKey).onsuccess = ({ target }) => {
            if (target.result.deletedAt) return cursor.continue();
            failure = new ValidationError("Số điện thoại đã có trong hồ sơ khác. Vui lòng kiểm tra lại.");
            tx.abort();
          };
        };
      }
      if (id) store.get(id).onsuccess = ({ target }) => checkPhone(target.result);
      else checkPhone(null);
    });
  }

  /* GET CUSTOMER */

  async function getCustomer(id) {
    const key = validateId(
      id,
      "Mã khách hàng"
    );

    const db = await databaseProvider();

    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        ["customers"],
        "readonly"
      );

      const req = tx
        .objectStore("customers")
        .get(key);

      tx.oncomplete = () => {
        const record = req.result;

        resolve(
          record && !record.deletedAt
            ? record
            : null
        );
      };

      tx.onabort = () => reject(
        tx.error ||
        new Error("Không thể đọc hồ sơ")
      );
    });
  }

  /* CUSTOMER LIST */

  async function readDirectory(options, income = false) {
    const keyword = validateOptionalText(
      options.keyword,
      "Từ khóa",
      200
    );

    const knownOnly = validateBoolean(
      options.knownOnly ?? false,
      "Lọc khách quen"
    );

    const channel = options.channel
      ? validateEnum(
          options.channel,
          CHANNEL_TYPES,
          "Kênh chăm sóc"
        )
      : null;

    const sortBy = validateEnum(
      options.sortBy ?? "recent",
      ["recent", "spent", "visits", "name", "debt"],
      "Sắp xếp"
    );

    const db = await databaseProvider();

    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        ["customers", "transactions", "transactionItems", ...rankStores],
        "readonly"
      );

      const customerReq = tx
        .objectStore("customers")
        .getAll();

      const readRanks = requestRankState(tx);
      const items = tx.objectStore("transactionItems").getAll();
      const transactionReq = tx
        .objectStore("transactions")
        .getAll();

      tx.onabort = () => reject(
        tx.error ||
        new Error("Không thể đọc danh sách")
      );

      tx.oncomplete = () => {
        try {
          const { rules } = readRanks();
          const matches = serviceMatches(items.result, rules);
          const reference = today();
          const stats = new Map();
          const latest = new Map();
          const ordinary = new Map();
          const recent = new Set();
          const start = income && shiftDay(reference, -29);
          const frequency = new Map();

          for (
            const row of
            transactionReq.result
          ) {
            const visit = isProfileVisit(row, reference);
            if (income && visit && row.businessDate >= start) recent.add(row.id);
            addProfileTransaction(stats, row, reference, matches);
            if (!row.customerId || !visit) continue;
            if (options.latestVisit && newerVisit(row, latest.get(row.customerId))) latest.set(row.customerId, row);
            if (income && !row.cardId && !row.cardUsageId && newerVisit(row, ordinary.get(row.customerId))) {
              ordinary.set(row.customerId, row);
            }
          }

          if (options.latestVisit) {
            const visits = new Map();
            for (const [id, row] of latest) {
              const visit = { receivedAmount: row.receivedAmount, services: [] };
              stats.get(id).latestVisit = visit;
              visits.set(row.id, visit);
            }
            const repeats = new Map();
            for (const [id, row] of ordinary) {
              const repeat = { isLatest: latest.get(id)?.id === row.id, date: row.businessDate, subtotal:row.subtotal, price:row.agreedAmount ?? row.receivedAmount, lines: [] };
              stats.get(id).repeat = repeat;
              repeats.set(row.id, repeat.lines);
            }
            for (const item of items.result) {
              if (item.deletedAt || item.isUpgradeSurcharge) continue;
              if (!visits.has(item.transactionId) && !repeats.has(item.transactionId) && !recent.has(item.transactionId)) continue;
              const name = [item.serviceNameSnapshot, item.variantNameSnapshot].filter(Boolean).join(" · ");
              if (name) visits.get(item.transactionId)?.services.push(!income ? name :
                name + " × " + item.quantity + " · " + formatMoney(item.unitPrice));
              if (!income || !Number.isSafeInteger(item.quantity) || item.quantity < 1) continue;
              const key = serviceKey(item);
              if (!item.giftSupplement && recent.has(item.transactionId)) {
                // Multiple quantities or price lines on one visit still count once.
                if (!frequency.has(key)) frequency.set(key, new Set());
                frequency.get(key).add(item.transactionId);
              }
              if (!item.cardUsageId && !item.giftSession) repeats.get(item.transactionId)?.push({
                key, name, price:item.unitPrice, quantity: item.quantity, position: item.position ?? 0
              });
            }
          }

          const debts=new Map();
          if (!income) for (const {source,balance} of receivables(transactionReq.result))
            debts.set(source.customerId,(debts.get(source.customerId) ?? 0n)+BigInt(balance));
          const rows = customerReq.result.filter(row => !row.deletedAt).map(row => {
            const info = stats.get(row.id) || { visitCount: 0, firstVisitDate: null, lastVisitDate: null };
            const { totalSpent, matched, ...visits } = info;
            const rank = profileRank(info.visitCount, row.isKnownCustomer, totalSpent, rules, matched);
            if (options.withRanks || sortBy === "spent") visits.totalSpent = totalSpent ?? 0n;
            if (debts.get(row.id)) visits.debt=debts.get(row.id);
            return { ...row, ...visits, rank, rankStyle: rules.tiers[rank] };
          });
          const records = filterCustomers(rows, { keyword, channel, sortBy, knownOnly, rank: options.rank });
          if (options.withRanks) return resolve({ records, tiers: rules.tiers });
          if (!income) return resolve(records);
          resolve({ records, frequency: new Map([...frequency].map(([key, ids]) => [key, ids.size])) });

        } catch (error) {
          reject(error);
        }
      };
    });
  }

  return Object.freeze({
    saveCustomer,
    getCustomer,
    listCustomers: (options = {}) => readDirectory(options),
    incomeDirectory: () => readDirectory({ latestVisit: true }, true)
  });
}

export const customers =
  createCustomerService();

export const saveCustomer =
  customers.saveCustomer;

export const getCustomer =
  customers.getCustomer;

export const listCustomers =
  customers.listCustomers;

/* END CUSTOMER SERVICE */
