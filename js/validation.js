/**
 * HÔM BEAUTY APP
 * Data Validation
 * Version 0.1
 */

export class ValidationError extends Error {
  constructor(message, field = null) {
    super(message);
    this.name = "ValidationError";
    this.field = field;
  }
}

/* REQUIRED TEXT */

export function validateRequiredText(
  value,
  field = "Nội dung",
  maxLength = 200
) {
  if (
    typeof value !== "string" ||
    !value.trim()
  ) {
    throw new ValidationError(
      field + " không được để trống",
      field
    );
  }

  const text = value.trim();

  if (text.length > maxLength) {
    throw new ValidationError(
      field + " quá dài",
      field
    );
  }

  return text;
}

/* OPTIONAL TEXT */

export function validateOptionalText(
  value,
  field = "Nội dung",
  maxLength = 5000
) {
  if (value == null || value === "") {
    return "";
  }

  if (typeof value !== "string") {
    throw new ValidationError(
      field + " không hợp lệ",
      field
    );
  }

  const text = value.trim();

  if (text.length > maxLength) {
    throw new ValidationError(
      field + " quá dài",
      field
    );
  }

  return text;
}

/* MONEY - INTEGER VND */

export function validateMoney(
  value,
  field = "Số tiền",
  allowZero = false
) {
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    (!allowZero && value === 0)
  ) {
    throw new ValidationError(
      field + " không hợp lệ",
      field
    );
  }

  return value;
}

/* QUANTITY */

export function validateQuantity(
  value,
  field = "Số lượng",
  allowZero = false
) {
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    (!allowZero && value === 0)
  ) {
    throw new ValidationError(
      field + " không hợp lệ",
      field
    );
  }

  return value;
}

/* LEAP YEAR */

function isLeapYear(year) {
  return (
    year % 4 === 0 &&
    (
      year % 100 !== 0 ||
      year % 400 === 0
    )
  );
}

/* BUSINESS DATE */

export function validateDate(
  value,
  field = "Ngày"
) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    throw new ValidationError(
      field + " không đúng định dạng",
      field
    );
  }

  const [year, month, day] =
    value.split("-").map(Number);

  const daysInMonth = [
    31,
    isLeapYear(year) ? 29 : 28,
    31, 30, 31, 30,
    31, 31, 30, 31,
    30, 31
  ];

  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth[month - 1]
  ) {
    throw new ValidationError(
      field + " không tồn tại",
      field
    );
  }

  return value;
}

/* MONTH */

export function validateMonth(
  value,
  field = "Tháng"
) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) ||
    value.startsWith("0")
  ) {
    throw new ValidationError(
      field + " không hợp lệ",
      field
    );
  }

  return value;
}

/* TIME */

export function validateTime(
  value,
  field = "Giờ"
) {
  if (
    typeof value !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)
  ) {
    throw new ValidationError(
      field + " không hợp lệ",
      field
    );
  }

  return value;
}

/* IDENTIFIER */

export function validateId(
  value,
  field = "Mã định danh",
  optional = false
) {
  if (
    optional &&
    (value == null || value === "")
  ) {
    return null;
  }

  if (
    typeof value !== "string" ||
    !value.trim() ||
    value !== value.trim() ||
    value.length > 128
  ) {
    throw new ValidationError(
      field + " không hợp lệ",
      field
    );
  }

  return value;
}

/* ENUM */

export function validateEnum(
  value,
  allowedValues,
  field = "Lựa chọn"
) {
  if (!allowedValues.includes(value)) {
    throw new ValidationError(
      field + " không hợp lệ",
      field
    );
  }

  return value;
}

/* BOOLEAN */

export function validateBoolean(
  value,
  field = "Trạng thái"
) {
  if (typeof value !== "boolean") {
    throw new ValidationError(
      field + " không hợp lệ",
      field
    );
  }

  return value;
}

/* SAFE MONEY TOTAL */

export function validateMoneyTotal(
  values,
  field = "Tổng số tiền"
) {
  if (!Array.isArray(values)) {
    throw new ValidationError(
      field + " không hợp lệ",
      field
    );
  }

  let total = 0;

  for (const value of values) {
    total += validateMoney(
      value,
      field,
      true
    );

    if (!Number.isSafeInteger(total)) {
      throw new ValidationError(
        field + " vượt giới hạn",
        field
      );
    }
  }

  return total;
}

/* END DATA VALIDATION */

export const validatePhone = value => validateOptionalText(value, "Số điện thoại", 40);

export const validateAccountName = value => validateOptionalText(value, "Tên tài khoản", 200);

export const validateIcon = value => validateOptionalText(value, "Biểu tượng", 64);
