/**
 * 過去の依頼の「依頼元」の名前。職員に紐付いたアカウントがあれば、その名前。なければ職員名。
 * 今の依頼は職員を指定しないので null（依頼元は、依頼を送ったアカウント = created_by）。
 */
export function resolveRequesterName(
  staffId: string | null,
  staffById: ReadonlyMap<string, { name: string; profile_id: string | null }>,
  accountName: ReadonlyMap<string, string>,
): string | null {
  const staff = staffId ? staffById.get(staffId) : undefined;
  if (!staff) return null;
  return (staff.profile_id ? accountName.get(staff.profile_id) : undefined) ?? staff.name;
}
