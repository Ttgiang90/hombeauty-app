/**
 * HÔM BEAUTY APP
 * Catalog Service
 * Version 0.2
 */

import { criteriaKeys, currentRules, defaultRankGroup, rankKey, validateRankRow } from "./ranks.js";
import { guarded, openDB, writeFailure } from "../db.js";

import {
  nextRevision,
  operationKey,
  createId,
  now
} from "../utils.js";

import {
  ValidationError, validateIcon,
  validateRequiredText,
  validateMoney,
  validateQuantity,
  validateId,
  validateBoolean
} from "../validation.js";

/* DEFAULT CATALOG */

const DEFAULT_GROUPS = [
  "Gội thư giãn",
  "Cắt & tạo kiểu",
  "Uốn tóc",
  "Duỗi tóc",
  "Nhuộm tóc",
  "Chăm sóc & phục hồi",
  "Nâng cấp",
  "Chỉnh sửa tóc"
];

const DEFAULT_EXPENSE_CATEGORIES = [
  "Vật tư & hóa chất",
  "Mặt bằng & phí quản lý",
  "Điện nước & Internet",
  "Marketing",
  "Thiết bị & dụng cụ",
  "Nhân công",
  "Vận hành",
  "Chi phí khác"
];

const CATALOG_STORES = [
  "serviceGroups",
  "services",
  "serviceVariants",
  "expenseCategories"
];

const ENTITY_TYPES = {
  serviceGroups: "serviceGroup",
  services: "service",
  serviceVariants: "serviceVariant",
  expenseCategories: "expenseCategory"
};

const SEED_KEY = "catalogSeedV1";

/* ATOMIC CATALOG TRANSACTION */

async function runCatalog(mode, action, extra = [], checkRanks = false) {
  const db = await openDB();

  return new Promise((resolve, reject) => {
    const names = [
      ...CATALOG_STORES, ...extra,
      "settings"
    ];

    if (mode === "readwrite" && !names.includes("auditLogs")) {
      names.push("auditLogs");
    }

    const tx = guarded(db, names, mode, reject);

    const data = {};

    let remaining = CATALOG_STORES.length + extra.length + 1 + Number(checkRanks);
    let result;
    let failure = null;

    tx.oncomplete = () => resolve(result);

    tx.onabort = () => reject(
      failure ||
      tx.error ||
      new Error("Thao tác danh mục bị hủy")
    );

    function abort(error) {
      failure = writeFailure(error);
      tx.abort();
    }

    function receive(key, value) {
      data[key] = value;
      remaining--;

      if (remaining !== 0) return;

      try {
        result = action(tx, data);
      } catch (error) {
        abort(error);
      }
    }

    for (const name of [...CATALOG_STORES, ...extra]) {
      const request = tx
        .objectStore(name)
        .getAll();

      request.onsuccess = () => {
        receive(name, request.result);
      };
    }

    if (checkRanks) {
      const request = tx.objectStore("settings").get(rankKey);
      request.onsuccess = () => receive("rankRow", request.result);
    }

    const seedRequest = tx
      .objectStore("settings")
      .get(SEED_KEY);

    seedRequest.onsuccess = () => {
      receive("seed", seedRequest.result);
    };
  });
}

/* AUDIT LOG */

function writeAudit(
  tx,
  storeName,
  action,
  before,
  after
) {
  tx.objectStore("auditLogs").add({
    id: createId(),
    entityType: ENTITY_TYPES[storeName],
    entityId: after?.id ?? before?.id,
    action,
    before: before ?? null,
    after: after ?? null,
    createdAt: now()
  });
}

/* INITIAL RECORD */

function createDefaultRecord(
  name,
  sortOrder,
  extra = {}
) {
  const timestamp = now();

  return {
    id: createId(),
    name,
    sortOrder,
    isActive: true,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...extra
  };
}

/* INITIALIZE CATALOG */

export async function initCatalog() {
  return runCatalog(
    "readwrite",
    (tx, data) => {

      if (data.seed?.value === true) {
        return false;
      }

      const definitions = [
        [
          "serviceGroups",
          DEFAULT_GROUPS
        ],
        [
          "expenseCategories",
          DEFAULT_EXPENSE_CATEGORIES
        ]
      ];

      for (const [storeName, defaults]
        of definitions) {

        if (data[storeName].length > 0) {
          continue;
        }

        const store = tx.objectStore(storeName);

        defaults.forEach((name, index) => {
          const extra =
            storeName === "expenseCategories"
              ? { icon: "" }
              : {};

          const record = createDefaultRecord(
            name,
            index + 1,
            extra
          );

          store.add(record);

          writeAudit(
            tx,
            storeName,
            "create",
            null,
            record
          );
        });
      }

      tx.objectStore("settings").put({
        key: SEED_KEY,
        value: true,
        updatedAt: now()
      });

      return true;
    }
  );
}

/* SORT CATALOG */

function sortRecords(records) {
  return [...records].sort((a, b) => {
    return (
      a.sortOrder - b.sortOrder ||
      a.name.localeCompare(b.name, "vi") ||
      a.id.localeCompare(b.id)
    );
  });
}

/* READ CATALOG */

export async function getCatalog() {
  await initCatalog();

  return runCatalog(
    "readonly",
    (tx, data) => ({
      serviceGroups: sortRecords(
        data.serviceGroups
      ),

      services: sortRecords(
        data.services
      ),

      serviceVariants: sortRecords(
        data.serviceVariants
      ),

      expenseCategories: sortRecords(
        data.expenseCategories
      )
    })
  );
}

/* VALIDATE STORE */

function validateStoreName(storeName) {
  if (!CATALOG_STORES.includes(storeName)) {
    throw new ValidationError(
      "Danh mục không hợp lệ"
    );
  }
}

/* SAVE CATALOG RECORD */

export async function saveCatalogItem(
  storeName,
  input
) {
  validateStoreName(storeName);

  await initCatalog();

  return runCatalog(
    "readwrite",
    (tx, data) => {

      const records = data[storeName];

      const editing = input.id != null;

      const id = editing
        ? validateId(input.id)
        : operationKey(input);

      const before = editing
        ? records.find(item => item.id === id)
        : null;

      if (editing && !before) {
        throw new ValidationError(
          "Không tìm thấy danh mục"
        );
      }

      const maxOrder = records.reduce(
        (max, item) =>
          Math.max(max, item.sortOrder),
        0
      );

      if (before && before.updatedAt !== input.expectedUpdatedAt) {
        throw new ValidationError("Danh mục đã thay đổi. Hãy sao chép nội dung và tải lại.");
      }
      const timestamp = nextRevision(before);

      const record = {
        ...(before || {}),

        id,

        name: validateRequiredText(
          input.name ?? before?.name,
          "Tên",
          200
        ),

        sortOrder: validateQuantity(
          input.sortOrder ??
          before?.sortOrder ??
          maxOrder + 1,
          "Thứ tự",
          true
        ),

        isActive: validateBoolean(
          input.isActive ??
          before?.isActive ??
          true
        ),

        createdAt:
          before?.createdAt ?? timestamp,

        updatedAt: timestamp
      };

      /* SERVICE */

      if (storeName === "services") {
        record.groupId = validateId(
          input.groupId ?? before?.groupId,
          "Nhóm dịch vụ"
        );

        const group = data.serviceGroups.find(
          item => item.id === record.groupId
        );

        if (!group) {
          throw new ValidationError(
            "Nhóm dịch vụ không tồn tại"
          );
        }

        record.defaultPrice = validateMoney(
          input.defaultPrice ??
          before?.defaultPrice,
          "Đơn giá",
          true
        );
      }

      /* SERVICE VARIANT */

      if (storeName === "serviceVariants") {
        record.serviceId = validateId(
          input.serviceId ?? before?.serviceId,
          "Dịch vụ"
        );

        const service = data.services.find(
          item => item.id === record.serviceId
        );

        if (!service) {
          throw new ValidationError(
            "Dịch vụ không tồn tại"
          );
        }

        record.defaultPrice = validateMoney(
          input.defaultPrice ??
          before?.defaultPrice,
          "Đơn giá",
          true
        );
      }

      /* EXPENSE CATEGORY */

      if (storeName === "expenseCategories") {
        record.icon = validateIcon(input.icon ?? before?.icon);
      }

      const store = tx.objectStore(storeName);

      if (editing) {
        store.put(record);
      } else {
        // Replaying a create after permanent deletion must not revive the ID.
        const prior = tx.objectStore("auditLogs").index("entityId").getAll(id);
        prior.onsuccess = () => {
          if (prior.result.some(row => row.entityType === ENTITY_TYPES[storeName])) tx.abort();
        };
        store.add(record);
      }

      writeAudit(
        tx,
        storeName,
        editing ? "update" : "create",
        before,
        record
      );

      return record;
    }
  );
}

/* HIDE OR RESTORE CATALOG ITEM */

export function setCatalogItemActive(
  storeName,
  id,
  isActive,
  expectedUpdatedAt
) {
  return saveCatalogItem(storeName, {
    expectedUpdatedAt,
    id: validateId(id),
    isActive: validateBoolean(isActive)
  });
}

// Include past versions and trash in the same guarded transaction as the delete.
const referenceFields = {
  serviceGroups: "groupId", services: "serviceId", serviceVariants: "variantId"
};

function references(value, field, id) {
  if (!value || typeof value !== "object") return false;
  return value[field] === id || Object.values(value).some(child => references(child, field, id));
}

export function deleteCatalogItem(store, id, expectedUpdatedAt) {
  validateStoreName(store);
  const field = referenceFields[store];
  if (!field) throw new ValidationError("Không thể xóa danh mục này");
  validateId(id);
  return runCatalog("readwrite", (tx, data) => {
    const item = data[store].find(row => row.id === id);
    if (!item || item.updatedAt !== expectedUpdatedAt)
      throw new ValidationError("Danh mục đã thay đổi. Hãy tải lại.");
    if (data.services.some(row => row.groupId === id && store === "serviceGroups") ||
        data.serviceVariants.some(row => row.serviceId === id && store === "services"))
      throw new ValidationError("Còn mục con, kể cả mục ẩn. Hãy chuyển hoặc xử lý từng mục trước.");
    if (store === "serviceGroups") {
      const rules = data.rankRow && currentRules(validateRankRow(data.rankRow).value);
      const required = rules ? criteriaKeys.some(key => rules.tiers[key].groupIds?.includes(id))
        : defaultRankGroup(item, data.seed, data.auditLogs);
      if (required) throw new ValidationError("Nhóm đang dùng để phân hạng khách hàng. Hãy bỏ chọn nhóm trong phân hạng trước khi xóa.");
    }
    const used = [data.transactions, data.transactionItems, data.cards, data.appointments,
      data.cardUsages, data.auditLogs.filter(row => !Object.values(ENTITY_TYPES).includes(row.entityType))];
    if (references(used, field, id))
      throw new ValidationError("Mục đã có lịch sử nghiệp vụ. Chỉ có thể ẩn.");
    tx.objectStore(store).delete(id);
    writeAudit(tx, store, "delete", item, null);
  }, ["transactions", "transactionItems", "cards", "appointments", "cardUsages", "auditLogs"], store === "serviceGroups");
}

/* ACTIVE SERVICE OPTIONS */

export async function getActiveCatalog() {
  const catalog = await getCatalog();

  const serviceGroups =
    catalog.serviceGroups.filter(
      item => item.isActive
    );

  const groupIds = new Set(
    serviceGroups.map(item => item.id)
  );

  const services = catalog.services.filter(
    item =>
      item.isActive &&
      groupIds.has(item.groupId)
  );

  const serviceIds = new Set(
    services.map(item => item.id)
  );

  const serviceVariants =
    catalog.serviceVariants.filter(
      item =>
        item.isActive &&
        serviceIds.has(item.serviceId)
    );

  const expenseCategories =
    catalog.expenseCategories.filter(
      item => item.isActive
    );

  return {
    serviceGroups,
    services,
    serviceVariants,
    expenseCategories
  };
}

/* END CATALOG SERVICE */
