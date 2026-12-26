import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  CircleDollarSign,
  CloudDownload,
  ExternalLink,
  Info,
  KeyRound,
  ListChecks,
  Plus,
  RefreshCw,
  Search,
  ServerCog,
  Settings2,
  Trash2,
} from 'lucide-react'
import { useState, type ReactNode, type SyntheticEvent } from 'react'
import { useFieldArray, useForm, useWatch, type FieldPath, type UseFormRegisterReturn } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useToast } from '../../app/toast-context'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, FormError, Input, LinkButton, PageHeader, QueryState } from '../../components/ui'
import { api, queryString } from '../../lib/api'
import { normalizeCatalogModel, normalizeCatalogProvider, normalizeList, normalizeProvider } from '../../lib/adapters'
import { cx, formatCompactNumber, formatMoney, formatPrice } from '../../lib/format'
import type { CatalogModel, CatalogProvider } from '../../lib/types'

const selectedModelSchema = z.object({
  catalogModelId: z.string().optional(),
  providerModelId: z.string().trim().min(1, '请输入实际模型 ID'),
  publicName: z.string().trim().min(1, '请输入公开模型名'),
  displayName: z.string().trim().optional(),
  enabled: z.boolean(),
  capabilities: z.array(z.string()),
  supportsStreamUsage: z.boolean().optional(),
  contextWindow: z.number().int().positive().optional(),
  maxInputTokens: z.number().int().positive().optional(),
  maxOutputTokens: z.number().int().positive().optional(),
  inputPerMillionTokens: z.number().min(0, '价格不能小于 0'),
  cachedInputPerMillionTokens: z.number().min(0, '价格不能小于 0'),
  outputPerMillionTokens: z.number().min(0, '价格不能小于 0'),
  currency: z.string().trim().length(3, '使用三位币种代码'),
  initializeSalePriceFromCatalog: z.boolean(),
})

const wizardSchema = z.object({
  source: z.enum(['catalog', 'custom']),
  catalogProviderId: z.string().optional(),
  providerId: z.string().trim().optional(),
  name: z.string().trim().min(1, '请输入提供商名称'),
  baseUrl: z.string().trim().url('请输入完整的 HTTP(S) Base URL'),
  credential: z.string().trim().min(1, '请输入供应商凭据'),
  authHeaderName: z.string().trim().min(1, '请输入认证 Header'),
  authScheme: z.string().trim(),
  selectedModels: z.array(selectedModelSchema).min(1, '请至少选择一个模型'),
}).superRefine((values, context) => {
  if (values.source === 'catalog' && !values.catalogProviderId) {
    context.addIssue({ code: 'custom', path: ['catalogProviderId'], message: '请选择一个目录提供商' })
  }
  const names = values.selectedModels.map((model) => model.publicName).filter(Boolean)
  if (new Set(names).size !== names.length) {
    context.addIssue({ code: 'custom', path: ['selectedModels'], message: '公开模型名不能重复' })
  }
})

type WizardForm = z.infer<typeof wizardSchema>
type Source = WizardForm['source']

const customModelSchema = z.object({
  providerModelId: z.string().trim().min(1, '请输入实际模型 ID'),
  publicName: z.string().trim().optional(),
  displayName: z.string().trim().optional(),
  contextWindow: z.string().refine((value) => !value || (Number.isInteger(Number(value)) && Number(value) > 0), '上下文必须是正整数'),
  maxOutputTokens: z.string().refine((value) => !value || (Number.isInteger(Number(value)) && Number(value) > 0), '最大输出必须是正整数'),
})
type CustomModelForm = z.infer<typeof customModelSchema>

const steps = [
  { number: 1, title: '选择来源', description: '目录或自定义端点', icon: CloudDownload },
  { number: 2, title: '配置连接', description: 'URL 与只写凭据', icon: Settings2 },
  { number: 3, title: '选择模型', description: '模型依附于此提供商', icon: ListChecks },
  { number: 4, title: '确认价格', description: '公开名与销售价格', icon: CircleDollarSign },
]

const compatibilityLabels = { openai: 'OpenAI', openai_compatible: 'OpenAI 兼容', manual_required: '需手动确认' } as const
const capabilityLabels: Record<string, string> = { chat: 'Chat', responses: 'Responses', embeddings: 'Embeddings', tools: '工具调用', vision: '视觉', reasoning: '推理', json: 'JSON', streaming: '流式' }

export default function ProviderWizardPage() {
  const [step, setStep] = useState(1)
  const [source, setSource] = useState<Source>('catalog')
  const [catalogSearch, setCatalogSearch] = useState('')
  const [modelSearch, setModelSearch] = useState('')
  const [showManual, setShowManual] = useState(false)
  const [selectedProvider, setSelectedProvider] = useState<CatalogProvider | null>(null)
  const [pendingManual, setPendingManual] = useState<CatalogProvider | null>(null)
  const [customCapabilities, setCustomCapabilities] = useState<string[]>(['chat'])
  const [supportsStreamUsage, setSupportsStreamUsage] = useState(true)
  const [compatibilityConfirmed, setCompatibilityConfirmed] = useState(false)
  const [showCredential, setShowCredential] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const form = useForm<WizardForm>({
    resolver: zodResolver(wizardSchema),
    mode: 'onBlur',
    defaultValues: {
      source: 'catalog', catalogProviderId: '', providerId: '', name: '', baseUrl: '', credential: '',
      authHeaderName: 'Authorization', authScheme: 'Bearer', selectedModels: [],
    },
  })
  const { fields, append, remove, replace } = useFieldArray({ control: form.control, name: 'selectedModels' })
  const selectedModels = useWatch({ control: form.control, name: 'selectedModels' })
  const customProviderId = useWatch({ control: form.control, name: 'providerId' }) || ''
  const providerName = useWatch({ control: form.control, name: 'name' })
  const providerId = source === 'catalog' ? selectedProvider?.id || '' : customProviderId

  const catalogQuery = useQuery({
    queryKey: ['catalog', 'providers', catalogSearch],
    queryFn: async () => normalizeList(await api.get<unknown>(`/catalog/providers${queryString({ query: catalogSearch })}`), normalizeCatalogProvider),
    enabled: source === 'catalog',
  })
  const modelsQuery = useQuery({
    queryKey: ['catalog', 'providers', selectedProvider?.id, 'models'],
    queryFn: async () => normalizeList(await api.get<unknown>(`/catalog/providers/${selectedProvider?.id}/models`), normalizeCatalogModel),
    enabled: source === 'catalog' && Boolean(selectedProvider?.id) && step >= 3,
  })
  const customForm = useForm<CustomModelForm>({ resolver: zodResolver(customModelSchema), defaultValues: { providerModelId: '', publicName: '', displayName: '', contextWindow: '', maxOutputTokens: '' } })

  const catalogProviders = (catalogQuery.data?.items || []).filter((provider) => showManual || provider.compatibility !== 'manual_required')
  const catalogModels = modelsQuery.data?.items || []
  const filteredModels = catalogModels.filter((model) => `${model.name} ${model.providerModelId}`.toLowerCase().includes(modelSearch.toLowerCase()))
  const modelReference = new Map(catalogModels.map((model) => [model.id, model]))

  const saveMutation = useMutation({
    mutationFn: async (values: WizardForm) => {
      if (values.source === 'catalog') {
        return api.post<unknown>('/providers/import', {
          catalogProviderId: values.catalogProviderId,
          name: values.name,
          baseUrl: values.baseUrl,
          credential: values.credential,
          authHeaderName: values.authHeaderName,
          authScheme: values.authScheme || null,
          confirmCompatibility: selectedProvider?.compatibility === 'manual_required' && compatibilityConfirmed,
          selectedModels: values.selectedModels.map((model) => ({
            catalogModelId: model.catalogModelId,
            publicName: model.publicName,
            initializeSalePriceFromCatalog: model.initializeSalePriceFromCatalog,
            inputPerMillion: model.inputPerMillionTokens,
            cachedInputPerMillion: model.cachedInputPerMillionTokens,
            outputPerMillion: model.outputPerMillionTokens,
          })),
        })
      }
      return api.post<unknown>('/providers', {
        name: values.name,
        baseUrl: values.baseUrl,
        credential: values.credential,
        authHeaderName: values.authHeaderName,
        authScheme: values.authScheme || null,
        models: values.selectedModels.map((model) => ({
          providerModelId: model.providerModelId,
          publicName: model.publicName,
          displayName: model.displayName || model.providerModelId,
          supportsChat: model.capabilities.includes('chat'),
          supportsResponses: model.capabilities.includes('responses'),
          supportsEmbeddings: model.capabilities.includes('embeddings'),
          supportsStreamUsage: model.supportsStreamUsage ?? true,
          contextWindow: model.contextWindow ?? null,
          maxOutputTokens: model.maxOutputTokens ?? null,
          inputPerMillion: model.inputPerMillionTokens,
          cachedInputPerMillion: model.cachedInputPerMillionTokens,
          outputPerMillion: model.outputPerMillionTokens,
        })),
      })
    },
    onSuccess: async (result) => {
      const raw = result && typeof result === 'object' ? result as Record<string, unknown> : {}
      const provider = normalizeProvider(raw.provider || result)
      await queryClient.invalidateQueries({ queryKey: ['providers'] })
      toast.success(`提供商已保存，共配置 ${selectedModels.length} 个模型`)
      navigate(provider.id ? `/providers/${provider.id}` : '/providers')
    },
  })

  const chooseSource = (value: Source) => {
    setSource(value)
    setCompatibilityConfirmed(false)
    form.setValue('source', value)
    form.clearErrors('catalogProviderId')
    replace([])
    if (value === 'custom') {
      setSelectedProvider(null)
      form.setValue('catalogProviderId', '')
      form.setValue('name', '')
      form.setValue('baseUrl', '')
    } else {
      form.setValue('providerId', '')
      form.setValue('name', selectedProvider?.name || '')
      form.setValue('baseUrl', selectedProvider?.baseUrl || '')
    }
  }

  const selectProvider = (provider: CatalogProvider) => {
    setSelectedProvider(provider)
    setCompatibilityConfirmed(false)
    form.setValue('catalogProviderId', provider.id)
    form.setValue('name', provider.name)
    form.setValue('baseUrl', provider.baseUrl || '')
    form.setValue('credential', '')
    form.clearErrors(['catalogProviderId', 'name', 'baseUrl'])
    replace([])
  }

  const requestSelectProvider = (provider: CatalogProvider) => {
    if (provider.compatibility === 'manual_required') setPendingManual(provider)
    else selectProvider(provider)
  }

  const nextStep = async (event: SyntheticEvent) => {
    event.preventDefault()
    let paths: FieldPath<WizardForm>[] = []
    if (step === 1) paths = source === 'catalog' ? ['catalogProviderId'] : ['name']
    if (step === 2) paths = ['name', 'baseUrl', 'credential', 'authHeaderName', 'authScheme']
    if (step === 3) paths = ['selectedModels']
    const valid = await form.trigger(paths)
    if (valid) setStep((value) => Math.min(4, value + 1))
  }

  const toggleModel = (model: CatalogModel) => {
    const index = selectedModels.findIndex((item) => item.catalogModelId === model.id)
    if (index >= 0) {
      remove(index)
      return
    }
    append({
      catalogModelId: model.id,
      providerModelId: model.providerModelId,
      publicName: `${providerId || 'provider'}/${model.providerModelId}`,
      displayName: model.name,
      enabled: true,
      capabilities: model.capabilities,
      supportsStreamUsage: true,
      contextWindow: model.contextLimit,
      maxInputTokens: model.maxInputTokens,
      maxOutputTokens: model.outputLimit,
      inputPerMillionTokens: 0,
      cachedInputPerMillionTokens: 0,
      outputPerMillionTokens: 0,
      currency: model.currency || 'USD',
      initializeSalePriceFromCatalog: false,
    })
  }

  const selectVisibleModels = () => {
    const additions = filteredModels.filter((model) => !selectedModels.some((item) => item.catalogModelId === model.id))
    additions.forEach((model) => toggleModel(model))
  }

  const addCustomModel = customForm.handleSubmit((values) => {
    const publicName = values.publicName?.trim() || `${providerId || 'provider'}/${values.providerModelId}`
    if (selectedModels.some((model) => model.providerModelId === values.providerModelId)) {
      customForm.setError('providerModelId', { message: '该实际模型 ID 已添加' })
      return
    }
    if (selectedModels.some((model) => model.publicName === publicName)) {
      customForm.setError('publicName', { message: '该公开模型名已添加' })
      return
    }
    append({
      providerModelId: values.providerModelId,
      publicName,
      displayName: values.displayName || values.providerModelId,
      enabled: true,
      capabilities: customCapabilities,
      supportsStreamUsage,
      contextWindow: values.contextWindow ? Number(values.contextWindow) : undefined,
      maxOutputTokens: values.maxOutputTokens ? Number(values.maxOutputTokens) : undefined,
      inputPerMillionTokens: 0,
      cachedInputPerMillionTokens: 0,
      outputPerMillionTokens: 0,
      currency: 'USD',
      initializeSalePriceFromCatalog: false,
    })
    customForm.reset()
    setCustomCapabilities(['chat'])
    setSupportsStreamUsage(true)
  })

  const applyReferencePrice = (index: number, model: CatalogModel) => {
    form.setValue(`selectedModels.${index}.inputPerMillionTokens`, model.cost.input ?? 0, { shouldValidate: true })
    form.setValue(`selectedModels.${index}.cachedInputPerMillionTokens`, model.cost.cachedInput ?? 0, { shouldValidate: true })
    form.setValue(`selectedModels.${index}.outputPerMillionTokens`, model.cost.output ?? 0, { shouldValidate: true })
    form.setValue(`selectedModels.${index}.currency`, model.currency, { shouldValidate: true })
    form.setValue(`selectedModels.${index}.initializeSalePriceFromCatalog`, true)
  }

  const save = form.handleSubmit(
    (values) => saveMutation.mutate(values),
    (errors) => {
      if (errors.catalogProviderId || errors.source) setStep(1)
      else if (errors.name || errors.baseUrl || errors.credential || errors.authHeaderName || errors.authScheme) setStep(2)
      else if (errors.selectedModels && !Array.isArray(errors.selectedModels)) setStep(3)
      else setStep(4)
      toast.error('请检查表单中的必填项和模型配置')
    },
  )

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="添加上游提供商" description="在一次保存中创建提供商、凭据、选中模型与初始销售价格。" back={{ to: '/providers', label: '返回提供商列表' }} />

      <ol className="mb-6 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2 sm:grid-cols-4" aria-label="添加提供商进度">
        {steps.map((item) => {
          const active = step === item.number
          const complete = step > item.number
          return (
            <li key={item.number}>
              <button type="button" disabled={item.number > step} onClick={() => item.number < step && setStep(item.number)} className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left transition', active && 'bg-teal-50', item.number < step && 'hover:bg-slate-50', item.number > step && 'cursor-not-allowed opacity-55')} aria-current={active ? 'step' : undefined}>
                <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold', complete ? 'bg-emerald-600 text-white' : active ? 'bg-teal-800 text-white' : 'bg-slate-100 text-slate-500')}>{complete ? <Check className="size-4" aria-hidden="true" /> : item.number}</span>
                <span className="min-w-0"><span className={cx('block text-sm font-medium', active ? 'text-teal-950' : 'text-slate-700')}>{item.title}</span><span className="mt-0.5 hidden truncate text-[11px] text-slate-400 md:block">{item.description}</span></span>
              </button>
            </li>
          )
        })}
      </ol>

      <form onSubmit={(event) => { if (step !== 4) { event.preventDefault(); void nextStep(event); return } void save(event) }} noValidate>
        {step === 1 && (
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 p-5 sm:p-6">
              <h2 className="text-base font-semibold text-slate-950">从哪里添加提供商？</h2>
              <p className="mt-1.5 text-sm text-slate-500">目录会预填兼容端点和模型元数据；自定义端点不会依赖 models.dev。</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <SourceCard active={source === 'catalog'} icon={<CloudDownload className="size-5" aria-hidden="true" />} title="从 models.dev 添加" description="使用本地目录快照中的供应商、模型与参考成本。" onClick={() => chooseSource('catalog')} />
                <SourceCard active={source === 'custom'} icon={<ServerCog className="size-5" aria-hidden="true" />} title="自定义 OpenAI 兼容" description="适用于私有部署、代理服务或目录之外的兼容端点。" onClick={() => chooseSource('custom')} />
              </div>
            </div>
            {source === 'catalog' ? (
              <div className="p-5 sm:p-6">
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" /><Input value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} className="pl-10" placeholder="搜索目录提供商" aria-label="搜索目录提供商" /></div>
                  <label className="flex min-h-11 items-center gap-2 text-sm text-slate-600"><input type="checkbox" className="size-4 rounded border-slate-300 accent-teal-800" checked={showManual} onChange={(event) => setShowManual(event.target.checked)} />显示需手动确认的条目</label>
                </div>
                {form.formState.errors.catalogProviderId && <p className="mb-3 text-sm text-red-700">{form.formState.errors.catalogProviderId.message}</p>}
                <QueryState isLoading={catalogQuery.isLoading} error={catalogQuery.error} onRetry={() => catalogQuery.refetch()} isEmpty={!catalogProviders.length} emptyTitle="目录中没有匹配的提供商" emptyDescription={catalogQuery.error ? undefined : '可调整搜索词、显示手动确认条目，或改用自定义端点。'}>
                  <div className="grid max-h-[440px] gap-3 overflow-y-auto pr-1 md:grid-cols-2">
                    {catalogProviders.map((provider) => {
                      const selected = selectedProvider?.id === provider.id
                      return (
                        <button key={provider.id} type="button" onClick={() => requestSelectProvider(provider)} className={cx('relative rounded-xl border p-4 text-left transition-all hover:-translate-y-px hover:border-teal-600 hover:shadow-sm', selected ? 'border-teal-700 bg-teal-50/60 ring-2 ring-teal-700/10' : 'border-slate-200 bg-white')} aria-pressed={selected}>
                          <div className="flex items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-sm font-semibold text-slate-700">{provider.name.slice(0, 1).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate font-semibold text-slate-900">{provider.name}</span>{selected && <CheckCircle2 className="size-4 shrink-0 text-teal-700" aria-hidden="true" />}</span><span className="mt-1 block truncate font-mono text-[11px] text-slate-400">{provider.baseUrl || provider.npm || '需手动配置端点'}</span></span></div>
                          <div className="mt-3 flex flex-wrap items-center gap-2"><Badge tone={provider.compatibility === 'manual_required' ? 'warning' : 'success'}>{compatibilityLabels[provider.compatibility]}</Badge>{provider.modelCount !== undefined && <span className="text-xs text-slate-500">{provider.modelCount} 个目录模型</span>}</div>
                        </button>
                      )
                    })}
                  </div>
                </QueryState>
              </div>
            ) : (
              <div className="p-5 sm:p-6">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field id="custom-name" label="提供商名称" required error={form.formState.errors.name?.message}><Input id="custom-name" placeholder="例如：内部模型服务" {...form.register('name')} /></Field>
                  <Field id="provider-slug" label="提供商标识" hint="用于生成默认公开模型名，可留空后手动编辑模型名。" error={form.formState.errors.providerId?.message}><Input id="provider-slug" className="font-mono" placeholder="internal-ai" {...form.register('providerId')} /></Field>
                </div>
                <div className="mt-5 flex items-start gap-2.5 rounded-lg bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-900"><Info className="mt-1 size-4 shrink-0" aria-hidden="true" />仅支持 OpenAI Chat Completions、Responses 或 Embeddings 兼容协议，不进行原生协议转换。</div>
              </div>
            )}
          </Card>
        )}

        {step === 2 && (
          <Card>
            <div className="border-b border-slate-100 p-5 sm:p-6"><h2 className="text-base font-semibold text-slate-950">配置连接</h2><p className="mt-1.5 text-sm text-slate-500">凭据只写不读，保存后无法在管理后台查看明文。</p></div>
            <div className="space-y-5 p-5 sm:p-6">
              {selectedProvider && <div className="flex flex-col gap-2 rounded-lg bg-slate-50 px-4 py-3 text-sm sm:flex-row sm:items-center"><span className="font-medium text-slate-800">目录来源：{selectedProvider.name}</span>{selectedProvider.doc && <a href={selectedProvider.doc} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-teal-800 hover:underline">查看提供商文档<ExternalLink className="size-3.5" aria-hidden="true" /></a>}{selectedProvider.env.length > 0 && <span className="text-xs text-slate-500 sm:ml-auto">常见凭据变量：{selectedProvider.env.join(', ')}</span>}</div>}
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="provider-name" label="显示名称" required error={form.formState.errors.name?.message}><Input id="provider-name" {...form.register('name')} /></Field>
                {source === 'custom' && <Field id="provider-id" label="公开模型名前缀" hint="仅用于生成默认公开名，不作为独立字段提交。" error={form.formState.errors.providerId?.message}><Input id="provider-id" className="font-mono" {...form.register('providerId')} /></Field>}
              </div>
              <Field id="base-url" label="Base URL" required hint="填写 OpenAI 兼容 API 根路径，通常以 /v1 结尾。" error={form.formState.errors.baseUrl?.message}><Input id="base-url" type="url" className="font-mono" placeholder="https://api.example.com/v1" {...form.register('baseUrl')} /></Field>
              <Field id="credential" label="供应商凭据" required hint="后端要求非空凭据；保存后只写不读。" error={form.formState.errors.credential?.message}><div className="relative"><Input id="credential" type={showCredential ? 'text' : 'password'} autoComplete="new-password" className="pr-12 font-mono" placeholder={selectedProvider?.env[0] ? `通常对应 ${selectedProvider.env[0]}` : '输入 API Key 或访问令牌'} {...form.register('credential')} /><button type="button" onClick={() => setShowCredential((value) => !value)} className="absolute right-0 top-0 grid size-11 place-items-center text-xs font-medium text-slate-500 hover:text-slate-900">{showCredential ? '隐藏' : '显示'}</button></div></Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="auth-header" label="认证 Header 名称" required error={form.formState.errors.authHeaderName?.message}><Input id="auth-header" className="font-mono" {...form.register('authHeaderName')} /></Field>
                <Field id="auth-scheme" label="认证 Scheme" hint="通常为 Bearer；无 Scheme 时可留空。" error={form.formState.errors.authScheme?.message}><Input id="auth-scheme" className="font-mono" placeholder="Bearer" {...form.register('authScheme')} /></Field>
              </div>
              <div className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 text-sm leading-6 text-slate-600"><Info className="mt-1 size-4 shrink-0 text-teal-800" aria-hidden="true" />后端会以 active 状态创建提供商和模型。保存后可在详情页测试连接，或禁用不需要的配置。</div>
            </div>
          </Card>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <Card className="overflow-hidden">
              <div className="border-b border-slate-100 p-5 sm:p-6"><div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start"><div><h2 className="text-base font-semibold text-slate-950">{source === 'catalog' ? '选择目录模型' : '添加自定义模型'}</h2><p className="mt-1.5 text-sm text-slate-500">只有选中的模型会写入此提供商，不会自动启用目录中的其他模型。</p></div><Badge tone="teal">已选 {selectedModels.length} 个</Badge></div></div>
              {source === 'catalog' ? (
                <>
                  <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center"><div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" /><Input value={modelSearch} onChange={(event) => setModelSearch(event.target.value)} className="pl-10" placeholder="搜索模型名称或 ID" aria-label="搜索目录模型" /></div><Button size="sm" onClick={selectVisibleModels} disabled={!filteredModels.length}>全选当前结果</Button><Button size="sm" variant="ghost" onClick={() => replace([])} disabled={!selectedModels.length}>清空选择</Button></div>
                  <QueryState isLoading={modelsQuery.isLoading} error={modelsQuery.error} onRetry={() => modelsQuery.refetch()} isEmpty={!catalogModels.length} emptyTitle="目录中没有此提供商的模型" emptyDescription="可返回选择自定义提供商，或确认本地目录快照是否完整。">
                    {!filteredModels.length ? <EmptyState title="没有匹配的模型" description="尝试其他模型 ID 或名称。" /> : <div className="divide-y divide-slate-100">{filteredModels.map((model) => {
                      const checked = selectedModels.some((item) => item.catalogModelId === model.id)
                      return <label key={model.id} className={cx('flex cursor-pointer items-start gap-3 p-4 transition hover:bg-slate-50 sm:px-5', checked && 'bg-teal-50/45')}><input type="checkbox" className="mt-1 size-4 shrink-0 rounded border-slate-300 accent-teal-800" checked={checked} onChange={() => toggleModel(model)} /><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="font-medium text-slate-900">{model.name}</span>{model.source === 'live' && <Badge tone="info">实时</Badge>}</span><span className="mt-1 block break-all font-mono text-xs text-slate-500">{model.providerModelId}</span><span className="mt-2 flex flex-wrap gap-1.5">{model.capabilities.slice(0, 5).map((capability) => <Badge key={capability}>{capabilityLabels[capability] || capability}</Badge>)}{model.contextLimit && <span className="text-xs text-slate-400">上下文 {formatCompactNumber(model.contextLimit)}</span>}</span></span><span className="hidden w-52 shrink-0 text-right text-xs leading-6 text-slate-500 sm:block"><span>输入 {formatPrice(model.cost.input, model.currency)}</span><br /><span>输出 {formatPrice(model.cost.output, model.currency)}</span></span></label>
                    })}</div>}
                  </QueryState>
                </>
              ) : <div className="p-5 sm:p-6"><CustomModelForm form={customForm} capabilities={customCapabilities} setCapabilities={setCustomCapabilities} supportsStreamUsage={supportsStreamUsage} setSupportsStreamUsage={setSupportsStreamUsage} onAdd={addCustomModel} /></div>}
              {form.formState.errors.selectedModels?.message && <p className="border-t border-red-100 bg-red-50 px-5 py-3 text-sm text-red-700">{form.formState.errors.selectedModels.message}</p>}
            </Card>

            {selectedModels.length > 0 && <Card><div className="border-b border-slate-100 px-5 py-4"><h3 className="text-sm font-semibold text-slate-900">已选模型</h3></div><div className="divide-y divide-slate-100">{selectedModels.map((model, index) => <div key={fields[index]?.id || `${model.providerModelId}-${index}`} className="flex items-center gap-3 px-5 py-3"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500"><Box className="size-4" aria-hidden="true" /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{model.providerModelId}</p><p className="mt-0.5 truncate font-mono text-xs text-slate-400">{model.publicName}</p></div><div className="hidden gap-1 sm:flex">{model.capabilities.slice(0, 3).map((capability) => <Badge key={capability}>{capabilityLabels[capability] || capability}</Badge>)}</div><Button type="button" variant="ghost" size="icon" className="size-9 text-slate-400 hover:text-red-700" onClick={() => remove(index)} aria-label={`移除 ${model.providerModelId}`}><Trash2 className="size-4" aria-hidden="true" /></Button></div>)}</div></Card>}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-950"><Info className="mt-1 size-4 shrink-0" aria-hidden="true" /><div><p className="font-medium">目录价格仅为参考成本，保存后不会自动跟随目录调价。</p><p className="mt-0.5 text-sky-800/75">请逐项确认公开模型名和 USD / 百万 Token 销售价。公开名必须全局唯一，服务端会在保存时最终校验。</p></div></div>
            <FormError error={saveMutation.error} />
            {fields.map((field, index) => {
              const model = selectedModels[index]
              const reference = model.catalogModelId ? modelReference.get(model.catalogModelId) : undefined
              return (
                <Card key={field.id} className="overflow-hidden">
                  <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/50 px-5 py-4 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><Box className="size-4 shrink-0 text-slate-400" aria-hidden="true" /><h3 className="truncate text-sm font-semibold text-slate-900">{model.providerModelId}</h3><Badge tone="success">将启用</Badge></div><p className="mt-1 text-xs text-slate-400">{reference ? 'models.dev 目录模型' : '自定义模型'} · {model.capabilities.map((item) => capabilityLabels[item] || item).join(' / ') || '未声明能力'}</p></div>{reference && <Button type="button" size="sm" onClick={() => applyReferencePrice(index, reference)}><RefreshCw className="size-3.5" aria-hidden="true" />带入参考价</Button>}</div>
                  <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)]">
                    <Field id={`public-name-${index}`} label="公开模型名" required hint="客户端请求中的 model 字段。" error={form.formState.errors.selectedModels?.[index]?.publicName?.message}><Input id={`public-name-${index}`} className="font-mono text-xs" {...form.register(`selectedModels.${index}.publicName`)} /></Field>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <PriceField id={`input-price-${index}`} label="输入" error={form.formState.errors.selectedModels?.[index]?.inputPerMillionTokens?.message} registration={form.register(`selectedModels.${index}.inputPerMillionTokens`, { valueAsNumber: true, onChange: () => form.setValue(`selectedModels.${index}.initializeSalePriceFromCatalog`, false) })} />
                      <PriceField id={`cached-price-${index}`} label="缓存输入" error={form.formState.errors.selectedModels?.[index]?.cachedInputPerMillionTokens?.message} registration={form.register(`selectedModels.${index}.cachedInputPerMillionTokens`, { valueAsNumber: true, onChange: () => form.setValue(`selectedModels.${index}.initializeSalePriceFromCatalog`, false) })} />
                      <PriceField id={`output-price-${index}`} label="输出" error={form.formState.errors.selectedModels?.[index]?.outputPerMillionTokens?.message} registration={form.register(`selectedModels.${index}.outputPerMillionTokens`, { valueAsNumber: true, onChange: () => form.setValue(`selectedModels.${index}.initializeSalePriceFromCatalog`, false) })} />
                    </div>
                  </div>
                  {reference && <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-100 px-5 py-3 text-xs text-slate-500"><span>目录参考：</span><span>输入 {formatMoney(reference.cost.input, reference.currency)}</span><span>缓存 {formatMoney(reference.cost.cachedInput, reference.currency)}</span><span>输出 {formatMoney(reference.cost.output, reference.currency)}</span><span>/ 百万 Token</span>{model.initializeSalePriceFromCatalog && <Badge tone="success">已确认带入参考价</Badge>}</div>}
                </Card>
              )
            })}
            <Card className="p-5"><h3 className="text-sm font-semibold text-slate-900">保存摘要</h3><dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4"><SummaryItem label="提供商" value={providerName} /><SummaryItem label="来源" value={source === 'catalog' ? 'models.dev 目录' : '自定义兼容端点'} /><SummaryItem label="选中模型" value={`${selectedModels.length} 个`} /><SummaryItem label="初始状态" value="active（保存后启用）" /></dl><div className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500"><KeyRound className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />凭据将加密写入服务端。保存成功后可在提供商详情中执行不计费的连接测试。</div></Card>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between gap-3 border-t border-slate-200 pt-5">
          {step > 1 ? <Button type="button" onClick={() => setStep((value) => value - 1)} disabled={saveMutation.isPending}><ArrowLeft className="size-4" aria-hidden="true" />上一步</Button> : <LinkButton to="/providers">取消</LinkButton>}
          <div className="flex items-center gap-3"><span className="hidden text-xs text-slate-400 sm:inline">步骤 {step} / 4</span>{step < 4 ? <Button key="wizard-next" type="button" variant="primary" onClick={nextStep}>下一步<ArrowRight className="size-4" aria-hidden="true" /></Button> : <Button key="wizard-save" type="submit" variant="primary" loading={saveMutation.isPending}><Check className="size-4" aria-hidden="true" />确认并保存</Button>}</div>
        </div>
      </form>

      <ConfirmDialog open={Boolean(pendingManual)} onClose={() => setPendingManual(null)} onConfirm={() => { if (pendingManual) { selectProvider(pendingManual); setCompatibilityConfirmed(true) } setPendingManual(null) }} title="手动确认协议兼容性" description={<>目录无法自动确认 <strong>{pendingManual?.name}</strong> 的 OpenAI 兼容性。请确认你提供的是 Chat Completions、Responses 或 Embeddings 兼容端点；原生 Anthropic 或 Gemini 协议不能直接使用。</>} confirmLabel="确认兼容并选择" />
    </div>
  )
}

function SourceCard({ active, icon, title, description, onClick }: { active: boolean; icon: ReactNode; title: string; description: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-pressed={active} className={cx('relative flex items-start gap-3 rounded-xl border p-4 text-left transition-all hover:-translate-y-px', active ? 'border-teal-700 bg-teal-50/60 ring-2 ring-teal-700/10' : 'border-slate-200 hover:border-slate-300')}><span className={cx('grid size-10 shrink-0 place-items-center rounded-lg', active ? 'bg-teal-800 text-white' : 'bg-slate-100 text-slate-600')}>{icon}</span><span className="min-w-0"><span className="block pr-6 text-sm font-semibold text-slate-900">{title}</span><span className="mt-1.5 block text-xs leading-5 text-slate-500">{description}</span></span>{active && <CheckCircle2 className="absolute right-4 top-4 size-4 text-teal-700" aria-hidden="true" />}</button>
}

function CustomModelForm({ form, capabilities, setCapabilities, supportsStreamUsage, setSupportsStreamUsage, onAdd }: { form: ReturnType<typeof useForm<CustomModelForm>>; capabilities: string[]; setCapabilities: (value: string[]) => void; supportsStreamUsage: boolean; setSupportsStreamUsage: (value: boolean) => void; onAdd: () => void }) {
  const toggleCapability = (capability: string) => setCapabilities(capabilities.includes(capability) ? capabilities.filter((item) => item !== capability) : [...capabilities, capability])
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-2"><Plus className="size-4 text-teal-800" aria-hidden="true" /><h3 className="text-sm font-semibold text-slate-900">填写模型信息</h3></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="custom-model-id" label="实际模型 ID" required hint="发送给上游的 model 值。" error={form.formState.errors.providerModelId?.message}><Input id="custom-model-id" className="font-mono" placeholder="例如：my-chat-model" {...form.register('providerModelId')} /></Field>
        <Field id="custom-display-name" label="显示名称" error={form.formState.errors.displayName?.message}><Input id="custom-display-name" placeholder="用于管理后台展示" {...form.register('displayName')} /></Field>
        <Field id="custom-public-name" label="公开模型名" hint="客户端通过此名称调用；留空时按前缀和实际模型 ID 生成。" error={form.formState.errors.publicName?.message}><Input id="custom-public-name" className="font-mono" placeholder="internal-ai/my-chat-model" {...form.register('publicName')} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field id="custom-context" label="上下文窗口" error={form.formState.errors.contextWindow?.message}><Input id="custom-context" type="number" min="1" placeholder="可选" {...form.register('contextWindow')} /></Field><Field id="custom-max-output" label="最大输出 Token" error={form.formState.errors.maxOutputTokens?.message}><Input id="custom-max-output" type="number" min="1" placeholder="可选" {...form.register('maxOutputTokens')} /></Field></div>
      </div>
      <fieldset className="mt-4"><legend className="text-sm font-medium text-slate-700">模型能力</legend><div className="mt-2 flex flex-wrap gap-2">{[['chat', 'Chat Completions'], ['responses', 'Responses'], ['embeddings', 'Embeddings']].map(([value, label]) => <label key={value} className={cx('flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs', capabilities.includes(value) ? 'border-teal-700 bg-teal-50 text-teal-900' : 'border-slate-200 bg-white text-slate-600')}><input type="checkbox" className="size-3.5 accent-teal-800" checked={capabilities.includes(value)} onChange={() => toggleCapability(value)} />{label}</label>)}<label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600"><input type="checkbox" className="size-3.5 accent-teal-800" checked={supportsStreamUsage} onChange={(event) => setSupportsStreamUsage(event.target.checked)} />流式响应包含 Usage</label></div></fieldset>
      <div className="mt-4 flex justify-end"><Button type="button" variant="primary" size="sm" onClick={onAdd}><Plus className="size-4" aria-hidden="true" />添加到列表</Button></div>
    </div>
  )
}

function PriceField({ id, label, error, registration }: { id: string; label: string; error?: string; registration: UseFormRegisterReturn }) {
  return <Field id={id} label={`${label}价格`} hint="每百万 Token" error={error}><Input id={id} type="number" min="0" step="0.000001" inputMode="decimal" className="font-mono text-sm" {...registration} /></Field>
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1.5 truncate font-medium text-slate-900" title={value}>{value || '—'}</dd></div>
}
