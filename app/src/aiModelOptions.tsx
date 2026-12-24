// Các dòng của ô chọn mô hình Claude, dùng chung cho trang quản trị và Tùy chọn > Trợ lý AI.
import { groupModels, modelOption, type ClaudeModel } from './aiModels';
import { t } from './i18n';

/** Nhóm "Mới nhất" (mô hình mới nhất của từng dòng) rồi nhóm "Các model khác". Danh sách không chia được dòng thì liệt kê thẳng. */
export function ClaudeOptions({ list, current }: { list: ClaudeModel[]; current?: string }) {
  const g = groupModels(list, current);
  if (!g.newest.length) return <>{g.other.map((m) => <option key={m.id} value={m.id}>{modelOption(m, false)}</option>)}</>;
  return (
    <>
      <optgroup label={t('Newest')}>{g.newest.map((m) => <option key={m.id} value={m.id}>{modelOption(m, true)}</option>)}</optgroup>
      {g.other.length > 0 && <optgroup label={t('Other models')}>{g.other.map((m) => <option key={m.id} value={m.id}>{modelOption(m, false)}</option>)}</optgroup>}
    </>
  );
}
