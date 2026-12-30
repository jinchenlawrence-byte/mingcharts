import type { SiteLang } from '@/lib/lang'
import { toHant } from '@/lib/hant'

export default function AnnualSample({ locale }: { locale: SiteLang }) {
  const t = (zh: string, en: string) => locale === 'en' ? en : locale === 'zh-Hant' ? toHant(zh) : zh
  return (
    <details className="hw-c-box my-4 text-sm leading-relaxed" data-annual-sample="">
      <summary className="cursor-pointer font-semibold text-ink py-1">
        {t('先看年运报告样本 · 无需填写资料', 'Read a sample before entering your details')}
      </summary>
      <p className="text-ink-light mt-3">{t('虚构案例节选，仅展示解读方式。传统命理内容仅供娱乐参考。', 'Fictional excerpt for illustration and entertainment only.')}</p>
      <h3 className="font-semibold text-ink mt-4">{t('年度主题 · 从独立完成到带领团队', 'Yearly theme · From doing the work to leading a team')}</h3>
      <p className="mt-1">{t('小林第一次负责跨部门项目。按这个案例的八字，日主偏弱，流年官星较旺。传统上，官星代表职责与约束。对小林来说，值得留意的是责任增加时，团队是否也给了相应的支持。', 'Lin is leading a project across departments for the first time. In this example, a relatively weak Day Master meets a strong Officer star, traditionally associated with duties and rules. When responsibilities grow, will Lin have enough support?')}</p>
      <h3 className="font-semibold text-ink mt-4">{t('流月节奏 · 两个月的不同侧重', 'Monthly rhythm · Two contrasting months')}</h3>
      <p className="mt-1"><b>{t('寅月', 'Tiger month')}</b> · {t('印星得力，侧重学习和借力。项目启动时，先向有经验的同事借一份交付清单，再分配任务。', 'The Resource star favors learning. Before assigning tasks, Lin could ask an experienced colleague for a delivery checklist.')}</p>
      <p className="mt-2"><b>{t('卯月', 'Rabbit month')}</b> · {t('合作关系成为重点。若两个部门都在等对方确认，可以把负责人、交付日期和验收标准写在同一页。', 'Cooperation comes into focus. If two teams are waiting for each other, Lin could agree on one owner, one deadline and a shared definition of done.')}</p>
    </details>
  )
}
