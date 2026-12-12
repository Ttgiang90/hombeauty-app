/**
 * HÔM BEAUTY APP
 * Customer Service - V0.3.1
 */

import { isProfileVisit, profileRank } from "./reports.js";
import { openDB } from "../db.js";

import {
  createId,
  today,
  now,
  normalizeText
} from "../utils.js";

import {
  ValidationError,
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

function validateChannels(value, name) {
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

    const accountName = validateOptionalText(
      channel.accountName,
      "Tên tài khoản",
      200
    );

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
  const timestamp = now();

  const name = validateRequiredText(
    input.name ?? previous?.name,
    "Tên khách hàng",
    200
  );

  const phone = validateOptionalText(
    input.phone ?? previous?.phone ?? "",
    "Số điện thoại",
    40
  );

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

    id: previous?.id ?? createId(),

    name,
    phone,
    isKnownCustomer,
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

  if (
    fields.some(value =>
      normalizeText(value || "")
        .includes(key)
    )
  ) {
    return true;
  }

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
      const tx = db.transaction(
        ["customers", "auditLogs"],
        "readwrite"
      );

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
            input.expectedUpdatedAt != null &&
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
          failure = error;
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
        ["customers", "transactions"],
        "readonly"
      );

      const customerReq = tx
        .objectStore("customers")
        .getAll();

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

          for (
            const row of
            transactionReq.result
          ) {
            if (!row.customerId || !isProfileVisit(row, reference)) {
              continue;
            }

            if (!stats.has(row.customerId)) {
              stats.set(row.customerId, {
                visitCount: 0,
                firstVisitDate: null,
                lastVisitDate: null
              });
            }

            const info =
              stats.get(row.customerId);

            info.visitCount++;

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

          const customers =
            customerReq.result
              .filter(row => !row.deletedAt)

              .filter(row =>
                matchesCustomer(row, keyword)
              )

              .filter(row =>
                !channel ||
                (row.channels || []).some(
                  item => item.type === channel
                )
              )

              .map(row => ({
                ...row,

                rank: profileRank(stats.get(row.id)?.visitCount ?? 0, row.isKnownCustomer),
                ...(stats.get(row.id) || {
                  visitCount: 0,
                  firstVisitDate: null,
                  lastVisitDate: null
                })
              }))
              .filter(row => !knownOnly || row.rank === "regular")
              .filter(row => !options.rank || (row.rank ?? "unranked") === options.rank);

          customers.sort((a, b) => {
            if (sortBy === "recent") {
              const dateOrder =
                (b.lastVisitDate || "")
                  .localeCompare(
                    a.lastVisitDate || ""
                  );

              if (dateOrder) {
                return dateOrder;
              }
            }

            return (
              a.name.localeCompare(
                b.name, "vi"
              ) ||
              a.id.localeCompare(b.id)
            );
          });

          resolve(customers);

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
