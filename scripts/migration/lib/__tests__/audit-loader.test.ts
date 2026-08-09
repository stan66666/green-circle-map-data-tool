import { parseCsv } from '../audit-loader.js';

describe('审计 CSV 读取', () => {
  it('保留引号内的逗号、双引号和换行', () => {
    const rows = parseCsv('id,text\r\n1,"说明,包含""引号""\n和换行"\r\n');
    expect(rows).toEqual([{ id: '1', text: '说明,包含"引号"\n和换行' }]);
  });
});
