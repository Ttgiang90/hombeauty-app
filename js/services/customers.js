/**
 * HÔM BEAUTY APP
 * Customer Service - V0.3.1
 */

import { isProfileVisit, profileRank, profileAmount } from "./reports.js";
import { guarded, openDB, writeFailure } from "../db.js";

import {
  nextRevision,
  operationKey,
  createId,
  today,
  now,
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

function buildCustomer(input, previous) {
  const timestamp = nextRevision(previous);

  const name = validateRequiredText(
    input.name ?? previous?.name,
    "Tên khách hàng",
    200
  );

  const phone = validatePhone(input.phone ?? previous?.phone ?? "");

  const note = validateOptionalText(
    input.note ?? previous?.note ?? "",
    "Ghi chú chung",
    5000
  );

  const isKnownCustomer = validateBoolean(
    input.isKnownCustomer ??
    previous?.isKnownCustomer ??
    false,
    "Khách quen"
  );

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
    faceRegistered: validateBoolean(input.faceRegistered === undefined
      ? previous?.faceRegistered ?? false : input.faceRegistered, "Đăng ký nhận diện khuôn mặt"),
    channels,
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

// Reuse a single directory snapshot while typing or changing filters.
export function filterCustomers(rows, { keyword, channel, sortBy, knownOnly, rank }) {
  const phone = /^[+().\d\s-]+$/.test(keyword) && digits(keyword);
  return rows.filter(row =>
    (!knownOnly || row.rank === "regular") &&
    (!rank || (row.rank ?? "unranked") === rank) &&
    (!channel || row.channels?.some(item => item.type === channel)) &&
    matchesCustomer(row, keyword)
  ).sort((a, b) => {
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

      if (id) {
        const req = store.get(id);

        req.onsuccess = () => {
          save(req.result);
        };

      } else {
        save(null);
      }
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

  async function listCustomers(
    options = {}
  ) {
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
      ["recent", "name"],
      "Sắp xếp"
    );

    const db = await databaseProvider();

    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        ["customers", "transactions", ...(options.latestVisit ? ["transactionItems"] : [])],
        "readonly"
      );

      const customerReq = tx
        .objectStore("customers")
        .getAll();

      const items = options.latestVisit ? tx.objectStore("transactionItems").getAll() : null;
      const transactionReq = tx
        .objectStore("transactions")
        .getAll();

      tx.onabort = () => reject(
        tx.error ||
        new Error("Không thể đọc danh sách")
      );

      tx.oncomplete = () => {
        try {
          const reference = today();
          const stats = new Map();
          const latest = new Map();

          for (
            const row of
            transactionReq.result
          ) {
            if (!row.customerId || row.deletedAt || row.businessDate > reference) {
              continue;
            }

            if (!stats.has(row.customerId)) {
              stats.set(row.customerId, {
                visitCount: 0, totalSpent: 0n,
                firstVisitDate: null,
                lastVisitDate: null
              });
            }

            const info =
              stats.get(row.customerId);

            info.totalSpent += profileAmount(row);
            if (!isProfileVisit(row, reference)) continue;
            info.visitCount++;
            const prev = latest.get(row.customerId);
            if (items && (!prev || row.businessDate > prev.businessDate ||
              (row.businessDate === prev.businessDate &&
                (row.createdAt > prev.createdAt || (row.createdAt === prev.createdAt && row.id < prev.id))))) {
              latest.set(row.customerId, row);
            }

            if (
              !info.firstVisitDate ||
              row.businessDate <
                info.firstVisitDate
            ) {
              info.firstVisitDate =
                row.businessDate;
            }

            if (
              !info.lastVisitDate ||
              row.businessDate >
                info.lastVisitDate
            ) {
              info.lastVisitDate =
                row.businessDate;
            }
          }

          if (items) {
            const visits = new Map();
            for (const [id, row] of latest) {
              const visit = { receivedAmount: row.receivedAmount, services: [] };
              stats.get(id).latestVisit = visit;
              visits.set(row.id, visit);
            }
            for (const item of items.result) {
              if (item.deletedAt || item.isUpgradeSurcharge) continue;
              const name = [item.serviceNameSnapshot, item.variantNameSnapshot].filter(Boolean).join(" · ");
              if (name) visits.get(item.transactionId)?.services.push(name);
            }
          }

          const rows = customerReq.result.filter(row => !row.deletedAt).map(row => {
            const info = stats.get(row.id) || { visitCount: 0, firstVisitDate: null, lastVisitDate: null };
            const { totalSpent, ...visits } = info;
            return { ...row, ...visits, rank: profileRank(info.visitCount, row.isKnownCustomer, totalSpent) };
          });
          resolve(filterCustomers(rows, { keyword, channel, sortBy, knownOnly, rank: options.rank }));

        } catch (error) {
          reject(error);
        }
      };
    });
  }

  return Object.freeze({
    saveCustomer,
    getCustomer,
    listCustomers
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
