const primaryFields = [
  ["fullName", "Full name"],
  ["licenseNumber", "Licence number"],
  ["dateOfBirth", "Date of birth"],
  ["dateOfIssue", "Issue date"],
  ["dateOfExpiry", "Expiry date"],
  ["fullAddress", "Address"],
  ["issuingAuthority", "Issuing authority"],
];

const fieldLabels = {
  bloodGroup: "Blood group",
  relatedPersonName: "Related person's name",
  restrictions: "Restrictions",
  endorsements: "Endorsements",
  additionalValidityDates: "Additional validity dates",
};
const primaryFieldKeys = new Set(primaryFields.map(([key]) => key));

function reviewEntries(fields) {
  return fields instanceof Map ? [...fields.entries()] : Object.entries(fields ?? {});
}

function labelFor(key) {
  if (fieldLabels[key]) return fieldLabels[key];
  const otherInformation = /^otherInformation\.(\d+)$/.exec(key);
  if (otherInformation) return `Additional information ${Number(otherInformation[1]) + 1}`;
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function getReviewedDetailRows(fields) {
  const entries = reviewEntries(fields);
  const values = new Map(entries);
  return {
    primary: primaryFields.map(([key, label]) => ({ label, value: values.get(key) })),
    additional: entries
      .filter(([key]) => !primaryFieldKeys.has(key))
      .map(([key, value]) => ({ label: labelFor(key), value })),
  };
}

export function displayReviewedValue(value) {
  if (value === null || value === undefined) return "—";
  const text = String(value).trim();
  return text || "—";
}
