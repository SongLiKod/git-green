<template>
  <div class="page">
    <!-- 移动端形态（Vant） -->
    <template v-if="isMobile">
      <van-empty v-if="!ctx" description="请在顶栏选择仓库" />
      <template v-else>
        <van-tabs :active="tab === 'workflows' ? 0 : tab === 'runs' ? 1 : 2" @change="onMTab">
          <van-tab title="工作流" />
          <van-tab title="运行记录" />
          <van-tab title="环境变量" />
        </van-tabs>

        <template v-if="tab === 'workflows'">
          <div class="m-toolbar">
            <van-button size="small" :loading="loading" @click="loadWorkflows">刷新</van-button>
          </div>
          <van-empty v-if="workflows.length === 0" description="暂无工作流" />
          <div v-for="(w, idx) in workflows" :key="w.id" class="m-card" @click="openWSheet(w)">
            <div class="m-card-head">
              <span v-if="settings.config.showRowIndex" class="m-idx">{{ idx + 1 }}</span>
              <div class="m-card-title">
                <div class="t">{{ w.name }}</div>
                <div class="m-sub">{{ w.path }}</div>
              </div>
              <van-tag :type="w.state === 'active' ? 'success' : 'default'">{{ w.state === 'active' ? '启用' : w.state }}</van-tag>
            </div>
          </div>
        </template>

<template v-else-if="tab === 'runs'">
          <div class="m-toolbar">
            <van-cell title="筛选" :value="runFilterName" style="flex: 1; padding: 0" @click="openRunFilter" />
            <van-button size="small" :loading="runsLoading" @click="refreshRuns">刷新</van-button>
            <van-switch v-model="autoRefresh" size="18" title="自动刷新" />
          </div>
          <van-empty v-if="runs.length === 0" description="暂无运行记录" />
          <div v-for="(r, idx) in runs" :key="r.id" class="m-card">
            <div class="m-card-head">
              <span v-if="settings.config.showRowIndex" class="m-idx">{{ idx + 1 }}</span>
              <div class="m-card-title">
                <div class="t" :title="runTitle(r)" @click.stop="openRunDetail(r)">#{{ r.run_number }} {{ runTitle(r) }}</div>
                <div class="m-sub">{{ r.head_branch }} · {{ r.event }} · {{ new Date(r.created_at).toLocaleString() }}</div>
                <div v-if="runTags[r.id]" class="m-sub m-rel">
                  <van-tag type="success" plain size="medium" class="mono">{{ runTags[r.id] }}</van-tag>
                </div>
                <div v-if="r.status !== 'completed' && runProgress[r.id]" class="m-sub m-prog">
                  <span class="m-prog-bar"><i :style="{ width: progPct(runProgress[r.id]) + '%' }" /></span>
                  <span class="m-prog-txt">
                    {{ runProgress[r.id].done }}/{{ runProgress[r.id].total }} 步<template v-if="runProgress[r.id].step"> · {{ runProgress[r.id].step }}</template>
                  </span>
                </div>
              </div>
              <van-tag :type="r.status !== 'completed' ? 'warning' : r.conclusion === 'success' ? 'success' : r.conclusion === 'cancelled' ? 'default' : 'danger'">
                {{ runText(r) }}
              </van-tag>
            </div>
            <div class="m-actions">
              <van-button size="mini" plain @click="openRunDetail(r)">完整描述</van-button>
              <van-button size="mini" type="primary" plain @click="openSteps(r)">进度</van-button>
              <van-button size="mini" type="primary" plain @click="openLogs(r)">日志</van-button>
              <van-button size="mini" type="primary" plain @click="openRunResult(r)">产物/结果</van-button>
              <van-button v-if="r.status !== 'completed'" size="mini" type="warning" plain @click="cancel(r)">取消</van-button>
              <van-button v-if="r.status === 'completed'" size="mini" plain @click="rerun(r)">重新运行</van-button>
            </div>
          </div>
          <van-button v-if="runsHasMore" block size="small" style="margin-top: 10px" :loading="runsLoadingMore" @click="loadMoreRuns">加载更多</van-button>
        </template>

        <template v-else>
          <div class="m-toolbar">
            <van-button size="small" :loading="varsLoading" @click="loadVars">刷新</van-button>
            <van-button size="small" type="primary" plain @click="openVarAdd">新增变量</van-button>
            <van-button size="small" type="primary" plain @click="openSecretAdd">新增密钥</van-button>
          </div>
          <div class="m-section-title">环境变量（Actions Variables）</div>
          <van-empty v-if="vars.length === 0" description="暂无环境变量" />
          <div v-for="v in vars" :key="v.name" class="m-card">
            <div class="m-card-head">
              <div class="m-card-title">
                <div class="t mono">{{ v.name }}</div>
                <div class="m-sub">{{ v.value }}</div>
              </div>
              <van-button size="mini" plain @click="openVarEdit(v)">编辑</van-button>
              <van-button size="mini" type="danger" plain @click="removeVariable(v.name)">删除</van-button>
            </div>
          </div>
          <div class="m-section-title">密钥（Secrets，值不可回读）</div>
          <van-empty v-if="secrets.length === 0" description="暂无密钥" />
          <div v-for="s in secrets" :key="s.name" class="m-card">
            <div class="m-card-head">
              <div class="m-card-title">
                <div class="t mono">{{ s.name }}</div>
                <div class="m-sub">更新于 {{ new Date(s.updated_at).toLocaleString() }}</div>
              </div>
              <van-button size="mini" plain @click="openSecretUpdate(s)">更新</van-button>
              <van-button size="mini" type="danger" plain @click="removeSecret(s.name)">删除</van-button>
            </div>
          </div>
        </template>

        <van-popup v-model:show="vDialog" position="bottom" round>
          <div class="m-popup">
            <div class="m-popup-title">{{ vMode === 'var' ? (vEdit ? '编辑变量' : '新增变量') : (vEdit ? '更新密钥' : '新增密钥') }}</div>
            <van-cell-group inset>
              <van-field v-model="vForm.name" label="名称" :readonly="vEdit" placeholder="如 MY_VAR" />
              <van-field v-model="vForm.value" :label="vMode === 'var' ? '值' : '密钥值'" placeholder="如 abc_123" />
            </van-cell-group>
            <van-button block type="primary" style="margin-top: 14px" :loading="saving" @click="submitVForm">保存</van-button>
          </div>
        </van-popup>

        <van-action-sheet
          v-model:show="wSheetVisible"
          :actions="[{ name: '手动触发' }, { name: '查看运行记录' }, { name: '编辑YML' }]"
          cancel-text="取消"
          close-on-click-action
          @select="onWSelect"
        />

        <van-popup v-model:show="triggerVisible" position="bottom" round>
          <div class="m-popup">
            <div class="m-popup-title">手动触发流水线</div>
            <van-cell-group inset>
              <van-cell title="工作流" :value="triggerTarget?.name" />
              <van-field :model-value="triggerRef" label="分支" placeholder="选择分支" readonly is-link @click="openBranchPicker" />
              <template v-for="inp in triggerInputs" :key="inp.id">
                <van-field
                  v-if="!isBoolInput(inp)"
                  :model-value="triggerVals[inp.id]"
                  :label="inputLabel(inp)"
                  :placeholder="inputPlaceholder(inp)"
                  @update:model-value="triggerVals[inp.id] = $event"
                />
                <van-field
                  v-else
                  :model-value="boolText(triggerVals[inp.id])"
                  :label="inputLabel(inp)"
                  readonly
                  is-link
                  placeholder="请选择"
                  @click="openBoolPicker(inp)"
                />
                <div v-if="isVersionInput(inp) && lastReleaseTag" class="m-tip" @click="fillLastTag(inp)">
                  上一个发布 tag：<b class="mono">{{ lastReleaseTag }}</b>（点击填入）
                </div>
              </template>
            </van-cell-group>
            <van-button block type="primary" style="margin-top: 14px" :loading="saving" @click="submitTrigger">触发运行</van-button>
          </div>
        </van-popup>

        <van-popup v-model:show="editorVisible" position="bottom" round :style="{ height: '86%' }">
          <div class="m-popup">
            <div class="m-popup-title" :title="editorPath">{{ shortenPath(editorPath, 30) }}</div>
            <van-field v-model="editorContent" type="textarea" rows="16" class="m-yml" :spellcheck="false" />
            <van-field v-model="commitMessage" placeholder="提交信息" style="margin-top: 8px" border />
            <div class="m-actions">
              <van-button block type="primary" :loading="saving" @click="saveWorkflowYml">保存并提交</van-button>
            </div>
          </div>
        </van-popup>

        <van-popup v-model:show="logsVisible" position="bottom" round :style="{ height: '86%' }">
          <div class="m-popup">
            <div class="m-popup-title">运行日志 #{{ logsRun?.run_number || '' }}</div>
            <div class="logs-now" :class="{ 'is-done': !logsRunning }">
              <span class="logs-now-dot" />
              <span class="logs-now-label">{{ logsRunning ? '当前步骤' : '状态' }}</span>
              <span class="logs-now-val">{{ logsCurrent || (logsRunning ? '等待步骤开始…' : '运行已结束') }}</span>
            </div>
            <pre class="m-logs">{{ logsText || '等待日志输出...' }}</pre>
            <div class="m-actions"><van-button block @click="closeLogs">关闭</van-button></div>
          </div>
        </van-popup>

        <van-popup v-model:show="stepsVisible" position="bottom" round :style="{ height: '86%' }">
          <div class="m-popup">
            <div class="m-popup-title">执行进度 #{{ stepsRun?.run_number || '' }}</div>
            <div class="steps-head">
              <van-tag :type="stepsRun && stepsRun.status !== 'completed' ? 'warning' : stepsRun?.conclusion === 'success' ? 'success' : 'danger'" size="medium">
                {{ stepsRun ? runText(stepsRun) : '' }}
              </van-tag>
              <span class="steps-head-sub">{{ stepsRun?.head_branch || '' }} · {{ stepsRun?.event || '' }}</span>
            </div>
            <div class="steps-live" :class="{ 'is-done': !stepsLive }">
              {{ stepsLive ? '运行中，每 3 秒自动刷新' : '已结束' }}
            </div>
            <RunStepsPanel :jobs="stepsJobs" :loading="stepsLoading" />
            <div class="m-actions"><van-button block @click="stepsVisible = false">关闭</van-button></div>
          </div>
        </van-popup>

        <van-popup v-model:show="resultVisible" position="bottom" round :style="{ height: '86%' }">
          <div class="m-popup">
            <div class="m-popup-title">产物 / 检查结果 #{{ resultRun?.run_number || '' }}</div>
            <div v-if="resultLoading" style="text-align: center; padding: 30px"><van-loading /></div>
            <template v-else>
              <div class="m-section-title">Artifacts（{{ runArtifacts.length }}）</div>
              <van-empty v-if="runArtifacts.length === 0" description="本次运行无产物" />
              <div v-for="art in runArtifacts" :key="art.id" class="m-card">
                <div class="m-card-head">
                  <div class="m-card-title">
                    <div class="t">{{ art.name }}</div>
                    <div class="m-sub">{{ fmtSize(art.size_in_bytes) }} · {{ art.expired ? '已过期' : '有效' }}</div>
                  </div>
                  <van-button size="mini" plain @click="openLink(art.archive_download_url, art.name)">链接</van-button>
                  <van-button size="mini" plain @click="showQr(art.archive_download_url, art.name)">二维码</van-button>
                  <van-button size="mini" type="primary" plain :loading="downloading === art.name" :disabled="art.expired" @click="downloadArtifact(art)">下载</van-button>
                </div>
              </div>
              <div class="m-section-title">Annotations（{{ annotations.length }}）</div>
              <van-empty v-if="annotations.length === 0" description="本次运行无检查注释" />
              <div v-for="(a, i) in annotations" :key="i" class="m-card">
                <div class="m-card-head">
                  <van-tag :type="a.item.annotation_level === 'failure' ? 'danger' : a.item.annotation_level === 'warning' ? 'warning' : 'default'">{{ levelText(a.item.annotation_level) }}</van-tag>
                  <div class="m-card-title">
                    <div class="t">{{ a.check }}</div>
                    <div class="m-sub">{{ a.item.path }}:{{ a.item.start_line }}</div>
                  </div>
                </div>
                <div class="ann-msg">{{ a.item.message }}</div>
              </div>
              <template v-if="runFailed">
                <div class="m-section-title">
                  <div class="err-head">
                    <span>异常 / 堆栈信息（自动截取失败处，完整日志可下载）</span>
                    <div class="err-actions">
                      <van-button size="mini" :loading="refreshing" @click="refreshRunResult">刷新</van-button>
                      <van-button size="mini" type="primary" plain :disabled="!runErrorRaw" @click="downloadErrorLog">下载错误日志</van-button>
                      <van-button size="mini" type="danger" plain :disabled="!runErrors" @click="copyRunErrors">一键复制</van-button>
                    </div>
                  </div>
                </div>
                <pre v-if="runErrors" class="error-box">{{ runErrors }}</pre>
                <van-empty v-else description="未从日志中提取到异常信息" />
              </template>
            </template>
            <div class="m-actions"><van-button block @click="closeRunResult">关闭</van-button></div>
          </div>
        </van-popup>

        <van-popup v-model:show="mPickerVisible" position="bottom" round>
          <van-picker :columns="mPickerColumns" @confirm="onMPickerConfirm" @cancel="mPickerVisible = false" />
        </van-popup>
      </template>
    </template>

    <!-- 桌面形态（Element Plus） -->
    <template v-else>
    <template v-if="ctx">
      <el-tabs v-model="tab" class="action-tabs" @tab-change="onTabChange">
        <el-tab-pane label="Workflow工作流" name="workflows">
          <el-table :data="workflows" border stripe v-loading="loading">
            <el-table-column v-if="settings.config.showRowIndex" type="index" label="#" width="55" />
            <el-table-column prop="name" label="工作流名称" min-width="160" />
            <el-table-column prop="path" label="文件路径" min-width="220">
              <template #default="{ row }"><span class="mono">{{ row.path }}</span></template>
            </el-table-column>
            <el-table-column label="状态" width="100">
              <template #default="{ row }">
                <el-tag size="small" :type="row.state === 'active' ? 'success' : 'info'">
                  {{ row.state === 'active' ? '启用' : row.state }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="280">
              <template #default="{ row }">
                <el-button link type="primary" @click="openTrigger(row)">触发</el-button>
                <el-button link @click="viewRuns(row)">运行记录</el-button>
                <el-button link type="primary" @click="openEditor(row)">编辑YML</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="执行记录" name="runs">
          <div class="runs-toolbar">
            <el-select v-model="runFilterWorkflow" clearable placeholder="全部工作流" style="width: 220px" @change="onRunFilterChange">
              <el-option v-for="w in workflows" :key="w.id" :label="w.name" :value="w.id" />
            </el-select>
            <el-button @click="refreshRuns">刷新</el-button>
            <el-checkbox v-model="autoRefresh">自动刷新（运行中实时状态）</el-checkbox>
          </div>
          <el-table :data="runs" border stripe v-loading="runsLoading">
            <el-table-column v-if="settings.config.showRowIndex" type="index" label="#" width="55" />
            <el-table-column label="运行" min-width="240">
              <template #default="{ row }">
                <span class="mono">#{{ row.run_number }}</span>
                <span class="run-title-text" :title="runTitle(row)" @click="openRunDetail(row)">{{ runTitle(row) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="head_branch" label="分支" width="140" />
            <el-table-column prop="event" label="触发方式" width="130" />
            <el-table-column label="发布tag" width="120">
              <template #default="{ row }">
                <el-tag v-if="runTags[row.id]" size="small" type="success" class="mono">{{ runTags[row.id] }}</el-tag>
                <span v-else class="tag-none">-</span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="190">
              <template #default="{ row }">
                <el-tag size="small" :type="runTagType(row)">{{ runText(row) }}</el-tag>
                <div v-if="row.status !== 'completed' && runProgress[row.id]" class="run-prog">
                  <div class="run-prog-bar"><i :style="{ width: progPct(runProgress[row.id]) + '%' }" /></div>
                  <div class="run-prog-txt" :title="runProgress[row.id].step">
                    <span>{{ runProgress[row.id].done }}/{{ runProgress[row.id].total }} 步</span>
                    <em v-if="runProgress[row.id].step">{{ runProgress[row.id].step }}</em>
                  </div>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="开始时间" width="170">
              <template #default="{ row }">{{ new Date(row.created_at).toLocaleString() }}</template>
            </el-table-column>
            <el-table-column label="操作" width="330">
              <template #default="{ row }">
                <el-button link type="primary" @click="openSteps(row)">进度</el-button>
                <el-button link type="primary" @click="openLogs(row)">日志</el-button>
                <el-button link type="primary" @click="openRunResult(row)">产物/结果</el-button>
                <el-button v-if="row.status !== 'completed'" link type="warning" @click="cancel(row)">取消</el-button>
                <el-button v-if="row.status === 'completed'" link @click="rerun(row)">重新运行</el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="runsHasMore" class="load-more">
            <el-button :loading="runsLoadingMore" @click="loadMoreRuns">加载更多</el-button>
          </div>
        </el-tab-pane>

        <el-tab-pane label="环境变量" name="vars">
          <div class="vars-toolbar">
            <el-button v-loading="varsLoading" @click="loadVars">刷新</el-button>
            <el-button type="primary" @click="openVarAdd">新增变量</el-button>
            <el-button type="primary" plain @click="openSecretAdd">新增密钥</el-button>
          </div>
          <div class="m-section-title">环境变量（Actions Variables）</div>
          <el-table :data="vars" border stripe v-loading="varsLoading">
            <el-table-column prop="name" label="名称" min-width="200"><template #default="{ row }"><span class="mono">{{ row.name }}</span></template></el-table-column>
            <el-table-column prop="value" label="值" min-width="200"><template #default="{ row }"><span class="mono">{{ row.value }}</span></template></el-table-column>
            <el-table-column prop="updated_at" label="更新时间" width="180">
              <template #default="{ row }">{{ new Date(row.updated_at).toLocaleString() }}</template>
            </el-table-column>
            <el-table-column label="操作" width="150">
              <template #default="{ row }">
                <el-button link type="primary" @click="openVarEdit(row)">编辑</el-button>
                <el-button link type="danger" @click="removeVariable(row.name)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <div class="m-section-title">密钥（Secrets，值不可回读，保存前本地加密）</div>
          <el-table :data="secrets" border stripe v-loading="varsLoading">
            <el-table-column prop="name" label="名称" min-width="200"><template #default="{ row }"><span class="mono">{{ row.name }}</span></template></el-table-column>
            <el-table-column prop="updated_at" label="更新时间" width="180">
              <template #default="{ row }">{{ new Date(row.updated_at).toLocaleString() }}</template>
            </el-table-column>
            <el-table-column label="操作" width="150">
              <template #default="{ row }">
                <el-button link type="primary" @click="openSecretUpdate(row)">更新</el-button>
                <el-button link type="danger" @click="removeSecret(row.name)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </template>
    <el-empty v-else description="请先选择仓库" />

    <el-dialog v-model="vDialog" :title="vMode === 'var' ? (vEdit ? '编辑变量' : '新增变量') : (vEdit ? '更新密钥' : '新增密钥')" width="480px">
      <el-form label-width="90px">
        <el-form-item label="名称" required>
          <el-input v-model="vForm.name" :disabled="vEdit" placeholder="如 MY_VAR" />
        </el-form-item>
        <el-form-item :label="vMode === 'var' ? '值' : '密钥值'" required>
          <el-input v-model="vForm.value" :type="vMode === 'var' ? 'text' : 'password'" :show-password="vMode === 'secret'" placeholder="如 abc_123" />
          <div v-if="vMode === 'secret'" class="form-tip">密钥将使用仓库公钥加密后写入，GitHub 无法回读明文</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="vDialog = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitVForm">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="triggerVisible" title="手动触发流水线" width="440px">
      <el-form label-width="80px">
        <el-form-item label="工作流">
          <span>{{ triggerTarget?.name }}</span>
        </el-form-item>
        <el-form-item label="分支">
          <el-select v-model="triggerRef" filterable style="width: 100%">
            <el-option v-for="b in branchNames" :key="b" :label="b" :value="b" />
          </el-select>
        </el-form-item>
        <el-form-item v-for="inp in triggerInputs" :key="inp.id" :label="inputLabel(inp)">
          <el-select v-if="isBoolInput(inp)" v-model="triggerVals[inp.id]" style="width: 100%">
            <el-option label="否（false）" value="false" />
            <el-option label="是（true）" value="true" />
          </el-select>
          <template v-else>
            <el-input v-model="triggerVals[inp.id]" :placeholder="inputPlaceholder(inp)" />
            <div v-if="isVersionInput(inp) && lastReleaseTag" class="form-tip trigger-tip" @click="fillLastTag(inp)">
              上一个发布 tag：<b class="mono">{{ lastReleaseTag }}</b>（点击填入）
            </div>
          </template>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="triggerVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitTrigger">触发运行</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="editorVisible" :title="`在线编辑 ${editorPath}`" width="760px" top="4vh">
      <el-input v-model="editorContent" type="textarea" :rows="22" class="yml-editor" spellcheck="false" />
      <el-input v-model="commitMessage" placeholder="提交信息（commit message）" style="margin-top: 10px" />
      <template #footer>
        <el-button @click="editorVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveWorkflowYml">保存并提交到远程仓库</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="logsVisible" :title="`运行日志 #${logsRun?.run_number || ''}（实时流式）`" width="820px" top="4vh">
      <div class="logs-now" :class="{ 'is-done': !logsRunning }">
        <span class="logs-now-dot" />
        <span class="logs-now-label">{{ logsRunning ? '当前步骤' : '状态' }}</span>
        <span class="logs-now-val">{{ logsCurrent || (logsRunning ? '等待步骤开始…' : '运行已结束') }}</span>
      </div>
      <pre ref="logsRef" class="logs-box">{{ logsText || '等待日志输出...' }}</pre>
      <template #footer>
        <el-tag v-if="logsRunning" type="warning">运行中，每3秒自动刷新...</el-tag>
        <el-button @click="closeLogs">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="stepsVisible"
      :title="`执行进度（运行 #${stepsRun?.run_number || ''}）`"
      width="760px"
      top="6vh"
      class="steps-dialog"
    >
      <div class="steps-head">
        <el-tag size="small" :type="stepsRun ? runTagType(stepsRun) : 'info'">{{ stepsRun ? runText(stepsRun) : '' }}</el-tag>
        <span class="steps-head-sub">{{ stepsRun?.display_title || stepsRun?.name || '' }} · {{ stepsRun?.head_branch || '' }} · {{ stepsRun?.event || '' }}</span>
      </div>
      <div class="steps-scroll">
        <RunStepsPanel :jobs="stepsJobs" :loading="stepsLoading" />
      </div>
      <template #footer>
        <el-tag v-if="stepsLive" type="warning">运行中，每 3 秒自动刷新…</el-tag>
        <el-tag v-else type="success">已结束</el-tag>
        <el-button @click="stepsVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="resultVisible" :title="`产物 / 检查结果（运行 #${resultRun?.run_number || ''}）`" width="860px" top="6vh" v-loading="resultLoading">
      <div v-if="!resultLoading">
        <div class="m-section-title">Artifacts（构建产物）</div>
        <el-table :data="runArtifacts" border stripe size="small">
          <el-table-column prop="name" label="名称" min-width="220" />
          <el-table-column label="大小" width="110">
            <template #default="{ row }">{{ fmtSize(row.size_in_bytes) }}</template>
          </el-table-column>
          <el-table-column label="过期" width="80">
            <template #default="{ row }">
              <el-tag size="small" :type="row.expired ? 'info' : 'success'">{{ row.expired ? '已过期' : '有效' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="created_at" label="生成时间" width="180">
            <template #default="{ row }">{{ new Date(row.created_at).toLocaleString() }}</template>
          </el-table-column>
          <el-table-column label="操作" width="170">
            <template #default="{ row }">
              <el-button link @click="openLink(row.archive_download_url, row.name)">链接</el-button>
              <el-button link @click="showQr(row.archive_download_url, row.name)">二维码</el-button>
              <el-button link type="primary" :loading="downloading === row.name" :disabled="row.expired" @click="downloadArtifact(row)">下载</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="m-section-title">Annotations（检查注释）</div>
        <el-table :data="annotations" border stripe size="small">
          <el-table-column label="级别" width="90">
            <template #default="{ row }">
              <el-tag size="small" :type="row.item.annotation_level === 'failure' ? 'danger' : row.item.annotation_level === 'warning' ? 'warning' : 'info'">{{ levelText(row.item.annotation_level) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="check" label="检查项" min-width="140" />
          <el-table-column label="位置" width="160">
            <template #default="{ row }">{{ row.item.path }}:{{ row.item.start_line }}</template>
          </el-table-column>
          <el-table-column prop="item.message" label="内容" min-width="240"><template #default="{ row }"><div class="ann-msg">{{ row.item.message }}</div></template></el-table-column>
        </el-table>
        <template v-if="runFailed">
          <div class="m-section-title">
<div class="err-head">
                <span>异常 / 堆栈信息（自动截取失败处，完整日志可下载）</span>
                <div class="err-actions">
                  <el-button size="small" :loading="refreshing" @click="refreshRunResult">刷新</el-button>
                  <el-button size="small" type="primary" plain :disabled="!runErrorRaw" @click="downloadErrorLog">下载错误日志</el-button>
                  <el-button size="small" type="danger" plain :disabled="!runErrors" @click="copyRunErrors">一键复制</el-button>
                </div>
              </div>
          </div>
          <pre v-if="runErrors" class="error-box">{{ runErrors }}</pre>
          <el-empty v-else description="未从日志中提取到异常信息" :image-size="60" />
        </template>
      </div>
      <template #footer>
        <el-button @click="closeRunResult">关闭</el-button>
      </template>
    </el-dialog>
    </template>

    <!-- 运行完整描述：列表空间有限时点击标题/「完整描述」查看全文 -->
    <el-dialog v-if="!isMobile" v-model="runDetailVisible" title="运行完整描述" width="560px">
      <template v-if="runDetail">
        <div class="run-detail-label">运行标题 / 描述</div>
        <div class="run-detail-title">{{ runTitle(runDetail) }}</div>
        <el-descriptions :column="1" border size="small" class="run-detail-desc">
          <el-descriptions-item label="运行编号">#{{ runDetail.run_number }}</el-descriptions-item>
          <el-descriptions-item label="工作流">{{ runDetail.name || '-' }}</el-descriptions-item>
          <el-descriptions-item label="分支 / 触发方式">{{ runDetail.head_branch || '-' }} · {{ runDetail.event || '-' }}</el-descriptions-item>
          <el-descriptions-item label="状态">{{ runText(runDetail) }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ new Date(runDetail.created_at).toLocaleString() }}</el-descriptions-item>
          <el-descriptions-item label="更新时间">{{ new Date(runDetail.updated_at).toLocaleString() }}</el-descriptions-item>
        </el-descriptions>
      </template>
      <template #footer>
        <el-button @click="copyRunTitle">复制描述</el-button>
        <el-button type="primary" @click="runDetailVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <van-popup v-else v-model:show="runDetailVisible" position="bottom" round>
      <div class="m-popup" v-if="runDetail">
        <div class="m-popup-title">运行完整描述</div>
        <div class="run-detail-label">运行标题 / 描述</div>
        <div class="run-detail-title">{{ runTitle(runDetail) }}</div>
        <van-cell-group inset class="run-detail-desc">
          <van-cell title="运行编号" :value="`#${runDetail.run_number}`" />
          <van-cell title="工作流" :value="runDetail.name || '-'" />
          <van-cell title="分支 / 触发方式" :value="`${runDetail.head_branch || '-'} · ${runDetail.event || '-'}`" />
          <van-cell title="状态" :value="runText(runDetail)" />
          <van-cell title="创建时间" :value="new Date(runDetail.created_at).toLocaleString()" />
          <van-cell title="更新时间" :value="new Date(runDetail.updated_at).toLocaleString()" />
        </van-cell-group>
        <div class="m-actions">
          <van-button block plain @click="copyRunTitle">复制描述</van-button>
          <van-button block @click="runDetailVisible = false">关闭</van-button>
        </div>
      </div>
    </van-popup>

    <el-dialog v-model="linkVisible" :title="linkTitle || '产物下载链接'" width="680px" top="10vh">
      <AcceleratedLink v-if="linkUrl" :url="linkUrl" kind="resource" qr-title="产物下载链接二维码" show-qr />
    </el-dialog>
    <QrDialog v-model="qrVisible" :text="qrText" :alt-text="qrAltText" :title="qrTitle" />
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'ActionManage' })
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAccountStore } from '@/stores/useAccountStore'
import { useRepoStore } from '@/stores/useRepoStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useLogStore } from '@/stores/useLogStore'
import {
  listWorkflows,
  listRuns,
  getWorkflowRun,
  triggerWorkflow,
  cancelRun,
  rerunRun,
  getRunLogs,
  listRunJobs,
  getWorkflowFileContent,
  saveWorkflowFile,
  parseWorkflowInputs,
  listRepoVariables,
  createRepoVariable,
  updateRepoVariable,
  deleteRepoVariable,
  listRepoSecrets,
  getSecretPublicKey,
  createOrUpdateSecret,
  deleteSecret,
  listRunArtifacts,
  listRunCheckRuns,
  listCheckRunAnnotations
} from '@/api/githubAction'
import type { Workflow, WorkflowRun, RunJob, RepoVariable, RepoSecret, RunArtifact, CheckRunAnnotation } from '@/api/githubAction'
import { type ApiResult } from '@/api/request'
import { getBranches } from '@/api/githubBranch'
import { base64ToUtf8 } from '@/utils/crypto'
import { listReleases } from '@/api/githubRelease'
import { shortenPath } from '@/utils/file'
import { saveDownload } from '@/utils/db'
import { executeDownload, saveBlob } from '@/utils/downloader'
import { blobDownload, saveNativeBlob } from '@/utils/platform'
import QrDialog from '@/components/QrDialog.vue'
import AcceleratedLink from '@/components/AcceleratedLink.vue'
import RunStepsPanel from '@/components/RunStepsPanel.vue'
import { accelerateDisplayUrl } from '@/utils/githubAccelerator'
import { useIsMobile } from '@/utils/platform'

const accountStore = useAccountStore()
const repoStore = useRepoStore()
const settings = useSettingsStore()
const logStore = useLogStore()
const isMobile = useIsMobile()
const route = useRoute()
const router = useRouter()

/* ---------- 移动端辅助 ---------- */
const wSheetVisible = ref(false)
const wSheetTarget = ref<Workflow | null>(null)
const mPickerVisible = ref(false)
const mPickerColumns = ref<{ text: string; value: string | number }[]>([])
let mPickerAction: 'branch' | 'runfilter' | 'bool' = 'branch'
let mBoolTargetId = ''

const runFilterName = computed(() => {
  if (!runFilterWorkflow.value) return '全部工作流'
  return workflows.value.find(w => w.id === runFilterWorkflow.value)?.name || '已筛选'
})

const vars = ref<RepoVariable[]>([])
const secrets = ref<RepoSecret[]>([])
const varsLoading = ref(false)
const vDialog = ref(false)
const vEdit = ref(false)
const vMode = ref<'var' | 'secret'>('var')
const vForm = reactive({ name: '', value: '' })

async function loadVars() {
  if (!ctx.value || varsLoading.value) return
  varsLoading.value = true
  try {
    const pat = await withPat()
    const [vr, sr] = await Promise.all([
      listRepoVariables(pat, ctx.value.owner, ctx.value.repo),
      listRepoSecrets(pat, ctx.value.owner, ctx.value.repo)
    ])
    if (vr.code === 200) vars.value = vr.data?.variables || []
    else if (vr.code === 401 || vr.code === 403) ElMessage.error(`变量加载失败：${vr.msg}`)
    if (sr.code === 200) secrets.value = sr.data?.secrets || []
    else if (sr.code === 401 || sr.code === 403) ElMessage.error(`密钥加载失败：${sr.msg}`)
  } finally {
    varsLoading.value = false
  }
}

function openVarAdd() {
  vMode.value = 'var'
  vEdit.value = false
  vForm.name = ''
  vForm.value = ''
  vDialog.value = true
}

function openVarEdit(row: RepoVariable) {
  vMode.value = 'var'
  vEdit.value = true
  vForm.name = row.name
  vForm.value = row.value
  vDialog.value = true
}

function openSecretAdd() {
  vMode.value = 'secret'
  vEdit.value = false
  vForm.name = ''
  vForm.value = ''
  vDialog.value = true
}

function openSecretUpdate(row: RepoSecret) {
  vMode.value = 'secret'
  vEdit.value = true
  vForm.name = row.name
  vForm.value = ''
  vDialog.value = true
}

async function submitVForm() {
  if (!ctx.value) return
  const name = vForm.name.trim()
  if (!name) return ElMessage.warning('请输入名称')
  if (!vForm.value.trim()) return ElMessage.warning('请输入值')
  saving.value = true
  const pat = await withPat()
  let res: ApiResult
  if (vMode.value === 'var') {
    res = vEdit.value
      ? await updateRepoVariable(pat, ctx.value.owner, ctx.value.repo, name, vForm.value.trim())
      : await createRepoVariable(pat, ctx.value.owner, ctx.value.repo, name, vForm.value.trim())
  } else {
    const pk = await getSecretPublicKey(pat, ctx.value.owner, ctx.value.repo)
    if (pk.code !== 200 || !pk.data) {
      saving.value = false
      return ElMessage.error(`获取加密公钥失败：${pk.msg}`)
    }
    res = await createOrUpdateSecret(pat, ctx.value.owner, ctx.value.repo, name, vForm.value.trim(), pk.data)
  }
  saving.value = false
  if (res.code === 200 || res.code === 201 || res.code === 204) {
    ElMessage.success(vMode.value === 'var' ? '变量已保存' : '密钥已保存')
    logStore.write({ module: 'action', action: vMode.value === 'var' ? '保存环境变量' : '保存密钥', detail: `${name} @ ${ctx.value.owner}/${ctx.value.repo}` })
    vDialog.value = false
    loadVars()
  } else {
    ElMessage.error(`保存失败：${res.msg}`)
  }
}

async function removeVariable(name: string) {
  if (!ctx.value) return
  try {
    await ElMessageBox.confirm(`确认删除环境变量「${name}」？`, '确认删除', { type: 'warning' })
  } catch {
    return
  }
  const pat = await withPat()
  const res = await deleteRepoVariable(pat, ctx.value.owner, ctx.value.repo, name)
  if (res.code === 204 || res.code === 200) {
    ElMessage.success('已删除')
    loadVars()
  } else ElMessage.error(`删除失败：${res.msg}`)
}

async function removeSecret(name: string) {
  if (!ctx.value) return
  try {
    await ElMessageBox.confirm(`确认删除密钥「${name}」？`, '确认删除', { type: 'warning' })
  } catch {
    return
  }
  const pat = await withPat()
  const res = await deleteSecret(pat, ctx.value.owner, ctx.value.repo, name)
  if (res.code === 204 || res.code === 200) {
    ElMessage.success('已删除')
    loadVars()
  } else ElMessage.error(`删除失败：${res.msg}`)
}

function onTabChange(name: string) {
  if (name === 'vars') loadVars()
  else if (name === 'runs') loadRuns()
}

function onMTab(index: number) {
  tab.value = index === 0 ? 'workflows' : index === 1 ? 'runs' : 'vars'
  if (tab.value === 'runs') loadRuns()
  else if (tab.value === 'vars') loadVars()
}

function openWSheet(w: Workflow) {
  wSheetTarget.value = w
  wSheetVisible.value = true
}

function onWSelect(action: { name: string }) {
  const w = wSheetTarget.value
  if (!w) return
  if (action.name === '手动触发') openTrigger(w)
  else if (action.name === '查看运行记录') viewRuns(w)
  else openEditor(w)
}

function openBranchPicker() {
  mPickerAction = 'branch'
  mPickerColumns.value = branchNames.value.map(b => ({ text: b, value: b }))
  mPickerVisible.value = true
}

function openRunFilter() {
  mPickerAction = 'runfilter'
  mPickerColumns.value = [{ text: '全部工作流', value: 0 }, ...workflows.value.map(w => ({ text: w.name, value: w.id }))]
  mPickerVisible.value = true
}

function openBoolPicker(inp: { id: string }) {
  mPickerAction = 'bool'
  mBoolTargetId = inp.id
  mPickerColumns.value = [
    { text: '否（false）', value: 'false' },
    { text: '是（true）', value: 'true' }
  ]
  mPickerVisible.value = true
}

function onMPickerConfirm(payload: { selectedValues: (string | number)[] }) {
  const v = payload.selectedValues[0]
  if (mPickerAction === 'branch') triggerRef.value = String(v)
  else if (mPickerAction === 'bool') triggerVals[mBoolTargetId] = String(v)
  else {
    runFilterWorkflow.value = Number(v) || undefined
    resetRunsPaging()
    loadRuns()
  }
  mPickerVisible.value = false
}

const ctx = computed(() => repoStore.currentOwnerName())
const tab = ref('workflows')
const loading = ref(false)
const runsLoading = ref(false)
const saving = ref(false)

const workflows = ref<Workflow[]>([])
const runs = ref<WorkflowRun[]>([])
const runFilterWorkflow = ref<number | undefined>(undefined)
/** 执行记录分页加载：默认只加载第一页，点「加载更多」再追加后续页（同提交历史列表交互） */
const runPage = ref(1)
const runTotal = ref(0)
const runsLoadingMore = ref(false)
const runsHasMore = computed(() => runs.value.length > 0 && runs.value.length < runTotal.value)
const autoRefresh = ref(false)
const branchNames = ref<string[]>([])

const triggerVisible = ref(false)
const triggerTarget = ref<Workflow | null>(null)
const triggerRef = ref('')
const triggerInputs = ref<ReturnType<typeof parseWorkflowInputs>>([])
const triggerVals = reactive<Record<string, string>>({})

type TriggerInput = (typeof triggerInputs.value)[number]

/** 上一个发布 tag（触发面板提示用，60 秒缓存） */
const lastReleaseTag = ref('')
let lastTagCache: { key: string; at: number; tag: string } | null = null

/** 是否为“发布 tag”类输入（yml 中的 version / tag 等） */
function isVersionInput(inp: TriggerInput) {
  const id = inp.id.toLowerCase()
  return id.includes('version') || id === 'tag' || id.includes('发布')
}

function inputLabel(inp: TriggerInput) {
  return isVersionInput(inp) ? '发布tag' : inp.id
}

/** boolean 类型输入（如 prerelease）渲染为下拉单选 */
function isBoolInput(inp: TriggerInput) {
  return inp.type === 'boolean'
}

function boolText(v?: string) {
  return v === 'true' ? '是（true）' : '否（false）'
}

function inputPlaceholder(inp: TriggerInput) {
  if (isVersionInput(inp) && lastReleaseTag.value) return `如 v1.2.0（上一个发布 tag：${lastReleaseTag.value}）`
  return inp.description || inp.id
}

/** 点击提示直接把上一个发布 tag 填入输入框 */
function fillLastTag(inp: TriggerInput) {
  if (lastReleaseTag.value) triggerVals[inp.id] = lastReleaseTag.value
}

/** 读取上一个发布 tag（最新一条非草稿 Release），用于触发面板提示 */
async function loadLastReleaseTag(force = false) {
  const c = ctx.value
  if (!c) return
  const key = `${c.owner}/${c.repo}`
  const now = Date.now()
  if (!force && lastTagCache && lastTagCache.key === key && now - lastTagCache.at < 60_000) {
    lastReleaseTag.value = lastTagCache.tag
    return
  }
  const pat = await withPat()
  const res = await listReleases(pat, c.owner, c.repo)
  if (res.code !== 200) return
  const tag = (res.data || []).find(r => !r.draft)?.tag_name || ''
  lastTagCache = { key, at: now, tag }
  lastReleaseTag.value = tag
}

const editorVisible = ref(false)
const editorPath = ref('')
const editorSha = ref('')
const editorWorkflowId = ref(0)
const editorContent = ref('')
const commitMessage = ref('Update workflow')

const logsVisible = ref(false)
const logsRun = ref<WorkflowRun | null>(null)
const logsText = ref('')
const logsRunning = ref(false)
const logsRef = ref<HTMLElement>()
let logsTimer: number | undefined
let refreshTimer: number | undefined

/** 日志面板顶部“当前执行到哪一步”（由日志轮询顺带回传的 Job/步骤实时推导） */
const logsJobs = ref<RunJob[]>([])
const logsCurrent = computed(() => {
  for (const job of logsJobs.value) {
    const s = (job.steps || []).find(x => x.status === 'in_progress')
    if (s) return `${job.name} › ${s.name}`
    if (job.status === 'in_progress') return `${job.name} › 准备中`
  }
  return ''
})

async function withPat() {
  return await accountStore.getPat(repoStore.currentAccountId)
}

async function loadWorkflows() {
  if (!ctx.value) return
  loading.value = true
  const pat = await withPat()
  const res = await listWorkflows(pat, ctx.value.owner, ctx.value.repo)
  loading.value = false
  if (res.code === 200) workflows.value = res.data?.workflows || []
  else ElMessage.error(`工作流加载失败：${res.msg}`)
  const bres = await getBranches(pat, ctx.value.owner, ctx.value.repo)
  if (bres.code === 200) branchNames.value = (bres.data || []).map(b => b.name)
}

/** 拉取已加载的各页（自动刷新时按已加载页数整体刷新，保持分页状态不缩水） */
async function loadRuns() {
  const c = ctx.value
  if (!c || runsLoadingMore.value) return
  runsLoading.value = true
  const pat = await withPat()
  const pages = Array.from({ length: runPage.value }, (_, i) => i + 1)
  const resps = await Promise.all(
    pages.map(p => listRuns(pat, c.owner, c.repo, runFilterWorkflow.value, p))
  )
  runsLoading.value = false
  const failed = resps.find(r => r.code !== 200)
  if (failed) {
    ElMessage.error(`运行记录加载失败：${failed.msg}`)
    return
  }
  runs.value = resps.flatMap(r => r.data?.workflow_runs || [])
  runTotal.value = resps[0]?.data?.total_count || runs.value.length
  maybeLoadRunProgress()
  void loadRunTags()
}

/** 加载更多：追加下一页运行记录 */
async function loadMoreRuns() {
  if (!ctx.value || runsLoadingMore.value || !runsHasMore.value) return
  runsLoadingMore.value = true
  const pat = await withPat()
  const res = await listRuns(pat, ctx.value.owner, ctx.value.repo, runFilterWorkflow.value, runPage.value + 1)
  runsLoadingMore.value = false
  if (res.code === 200) {
    runs.value = [...runs.value, ...(res.data?.workflow_runs || [])]
    runPage.value += 1
    if (res.data?.total_count) runTotal.value = res.data.total_count
  } else ElMessage.error(`加载更多失败：${res.msg}`)
}

/** 切换筛选工作流：重置分页从头加载 */
function resetRunsPaging() {
  runPage.value = 1
  runTotal.value = 0
  runs.value = []
}

/* ---------- 运行记录 → 发布 tag（实际执行关联）
 * 踩过的坑，全部按实际数据修正：
 *  · 草稿式发布（先建草稿再上传产物）的 Release.created_at 只是草稿创建时间，会成片早于实际发布，
 *    时间对齐必须用 published_at；
 *  · GitHub 的 tag 默认落在默认分支当时的 HEAD（target_commitish=main），不是发布运行的提交，
 *    所以 tag sha ↔ head_sha 关联必然错，禁用；
 *  · API 不返回 workflow_dispatch 的 inputs，无法凭输入匹配，禁用。
 * 实际执行的判据（优先级从高到低）：
 *  1) 该次运行里有名字含 release/publish/发布 且成功的 Job，其完成时间距发布 ≤3 分钟——就是它发布的；
 *  2) 无 1) 时兜底：发布时刻只落在一次运行的时间窗内，且距其完成时间 ≤2 分钟；
 *  并列或都不满足则不显示（宁可不显示，也不显示错）。 */
const runTags = ref<Record<number, string>>({})
interface ReleaseInfo {
  tag: string
  /** 发布时间戳（ms），published_at 优先、缺失回落 created_at */
  at: number
}
let releaseCache: { key: string; at: number; releases: ReleaseInfo[] } | null = null
/** run jobs 缓存（发布判定要读 Job，TTL 比 Release 长，避免每轮重复拉取） */
const jobsCache = new Map<number, { at: number; jobs: RunJob[] }>()
const TAG_MAP_TTL = 60_000
const JOBS_TTL = 300_000
let tagsLoading = false

/** 手动刷新时强制重新拉取（自动刷新走 60 秒缓存，避免请求过多） */
function refreshRuns() {
  releaseCache = null
  jobsCache.clear()
  loadRuns()
}

/** 取某次运行的 Job 列表（带缓存；失败返回 null 不参与判定） */
async function runJobsOf(owner: string, repo: string, runId: number): Promise<RunJob[] | null> {
  const hit = jobsCache.get(runId)
  if (hit && Date.now() - hit.at < JOBS_TTL) return hit.jobs
  const pat = await withPat()
  const res = await listRunJobs(pat, owner, repo, runId)
  if (res.code !== 200 || !res.data) return null
  const jobs = res.data.jobs || []
  jobsCache.set(runId, { at: Date.now(), jobs })
  return jobs
}

async function loadRunTags() {
  const c = ctx.value
  if (!c || !runs.value.length) {
    runTags.value = {}
    return
  }
  const key = `${c.owner}/${c.repo}`
  const now = Date.now()
  if (releaseCache?.key !== key) {
    runTags.value = {}
    jobsCache.clear()
  }

  let cache =
    releaseCache && releaseCache.key === key && now - releaseCache.at < TAG_MAP_TTL ? releaseCache : null

  if (!cache) {
    if (tagsLoading) return // 只拉一轮，结束后下一次 loadRuns 自然命中缓存
    tagsLoading = true
    try {
      const pat = await withPat()
      const relRes = await listReleases(pat, c.owner, c.repo)
      if (relRes.code === 200) {
        cache = {
          key,
          at: Date.now(),
          // 仅统计已发布的 Release（草稿不计），列表本身按创建时间新→旧
          releases: (relRes.data || [])
            .filter(r => !r.draft)
            .map(r => ({ tag: r.tag_name, at: Date.parse(r.published_at || r.created_at) || 0 }))
        }
        releaseCache = cache
      }
    } finally {
      tagsLoading = false
    }
    if (!cache) return // 拉取失败：保留现有显示
  }

  const next: Record<number, string> = {}
  const claimed = new Set<number>()
  for (const rel of cache.releases) {
    if (!rel.at) continue
    // 候选：发布时刻落在该次运行时间窗内（run 列表已排除 PR 运行）
    const cands = runs.value.filter(r => {
      if (claimed.has(r.id)) return false
      const s = Date.parse(r.created_at)
      const e = Date.parse(r.updated_at)
      return rel.at >= s - 60_000 && rel.at <= e + 60_000
    })
    if (!cands.length) continue
    const scored: { id: number; score: number; dist: number }[] = []
    for (const r of cands.slice(0, 8)) {
      const jobs = await runJobsOf(c.owner, c.repo, r.id)
      // 判据 1：成功的发布类 Job，完成时间贴近 Release 发布时间
      const pub = (jobs || []).find(
        j =>
          j.conclusion === 'success' &&
          /release|publish|发布/i.test(j.name) &&
          j.completed_at &&
          Math.abs(Date.parse(j.completed_at) - rel.at) <= 180_000
      )
      if (pub) {
        scored.push({ id: r.id, score: 8, dist: Math.abs(Date.parse(pub.completed_at!) - rel.at) })
      } else if (!jobs) {
        // Job 拉取失败：退回时间窗兜底，但要求贴得更近
        const e = Date.parse(r.updated_at)
        if (Math.abs(e - rel.at) <= 120_000) scored.push({ id: r.id, score: 2, dist: Math.abs(e - rel.at) })
      } else {
        // 判据 2：无发布 Job 名匹配时，仅当运行刚结束即发布才兜底
        const e = Date.parse(r.updated_at)
        if (Math.abs(e - rel.at) <= 120_000) scored.push({ id: r.id, score: 1, dist: Math.abs(e - rel.at) })
      }
    }
    if (!scored.length) continue
    scored.sort((a, b) => b.score - a.score || a.dist - b.dist)
    if (scored.length > 1 && scored[0].score === scored[1].score && scored[0].dist === scored[1].dist)
      continue // 并列无法确定 → 宁可不显示
    claimed.add(scored[0].id)
    next[scored[0].id] = rel.tag
  }
  runTags.value = next
}

/* ---------- 列表内联步骤进度：仅对运行中的 Run 拉 Job/步骤（节流，避免限流） ---------- */
type RunProgress = { done: number; total: number; step: string }
const runProgress = ref<Record<number, RunProgress>>({})
let progressSeq = 0
let lastProgressAt = 0

function progPct(p: RunProgress) {
  return p.total ? Math.round((p.done / p.total) * 100) : 0
}

function maybeLoadRunProgress() {
  const now = Date.now()
  if (now - lastProgressAt < 5000) return
  lastProgressAt = now
  loadRunProgress()
}

async function loadRunProgress() {
  const seq = ++progressSeq
  const c = ctx.value
  const pending = runs.value.filter(r => r.status !== 'completed').slice(0, 3)
  const next: Record<number, RunProgress> = {}
  if (!c || !pending.length) {
    runProgress.value = next
    return
  }
  const pat = await withPat()
  await Promise.all(
    pending.map(async r => {
      const res = await listRunJobs(pat, c.owner, c.repo, r.id)
      if (res.code !== 200 || !res.data) return
      let done = 0
      let total = 0
      let step = ''
      for (const job of res.data.jobs || []) {
        for (const s of job.steps || []) {
          total++
          if (s.status === 'completed') done++
          if (!step && s.status === 'in_progress') step = `${job.name} › ${s.name}`
        }
        if (!step && job.status === 'in_progress') step = `${job.name} › 准备中`
      }
      next[r.id] = { done, total, step }
    })
  )
  if (seq !== progressSeq) return
  runProgress.value = next
}

function runTagType(row: WorkflowRun) {
  if (row.status === 'in_progress' || row.status === 'queued') return 'warning'
  if (row.conclusion === 'success') return 'success'
  if (row.conclusion === 'cancelled') return 'info'
  return 'danger'
}

/** 运行标题/描述（列表空间不足时可在详情弹窗中看全文） */
function runTitle(row: WorkflowRun): string {
  return row.display_title || row.name || `运行 #${row.run_number}`
}

const runDetailVisible = ref(false)
const runDetail = ref<WorkflowRun | null>(null)

function openRunDetail(row: WorkflowRun) {
  runDetail.value = row
  runDetailVisible.value = true
}

async function copyRunTitle() {
  if (!runDetail.value) return
  const text = runTitle(runDetail.value)
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      ElMessage.success('完整描述已复制')
    } catch {
      ElMessage.warning('复制失败，请手动选择文本复制')
    }
  } else {
    ElMessage.warning('复制失败，请手动选择文本复制')
  }
}

function runText(row: WorkflowRun) {
  if (row.status === 'in_progress') return '运行中'
  if (row.status === 'queued') return '排队中'
  if (row.status === 'completed') {
    return ({ success: '成功', failure: '失败', cancelled: '取消', skipped: '跳过', neutral: '无结果', timed_out: '超时', action_required: '需处理' } as Record<string, string>)[row.conclusion || ''] || row.conclusion || '未知'
  }
  return row.status
}

function fmtSize(bytes: number) {
  if (!bytes && bytes !== 0) return '-'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function levelText(level: string) {
  return ({ failure: '失败', warning: '警告', notice: '提示' } as Record<string, string>)[level] || level
}

function viewRuns(w: Workflow) {
  runFilterWorkflow.value = w.id
  tab.value = 'runs'
  resetRunsPaging()
  loadRuns()
}

function onRunFilterChange() {
  resetRunsPaging()
  loadRuns()
}

async function openTrigger(w: Workflow) {
  if (!ctx.value) return
  triggerTarget.value = w
  triggerRef.value = repoStore.currentRepo?.default_branch || branchNames.value[0] || 'main'
  triggerInputs.value = []
  Object.keys(triggerVals).forEach(k => delete triggerVals[k])
  triggerVisible.value = true
  const pat = await withPat()
  const fc = await getWorkflowFileContent(pat, ctx.value.owner, ctx.value.repo, w.path, triggerRef.value)
  if (fc.code === 200 && fc.data?.content) {
    triggerInputs.value = parseWorkflowInputs(base64ToUtf8(fc.data.content))
    for (const inp of triggerInputs.value) triggerVals[inp.id] = inp.default || (inp.type === 'boolean' ? 'false' : '')
  }
  void loadLastReleaseTag()
}

async function submitTrigger() {
  if (!ctx.value || !triggerTarget.value) return
  saving.value = true
  const pat = await withPat()
  const inputs: Record<string, string> = {}
  for (const inp of triggerInputs.value) inputs[inp.id] = (triggerVals[inp.id] ?? '').trim()
  const res = await triggerWorkflow(pat, ctx.value.owner, ctx.value.repo, triggerTarget.value.id, triggerRef.value, inputs)
  saving.value = false
  if (res.code === 200 || res.code === 202) {
    ElMessage.success('流水线已触发（若失败请确认该Workflow是否支持 workflow_dispatch 事件）')
    logStore.write({ module: 'action', action: '触发流水线', detail: `${triggerTarget.value.name} @ ${triggerRef.value}`, level: 'warning' })
    // 本地 tag 映射缓存失效，保证新产生的发布 tag 能立刻显示在历史记录上
    releaseCache = null
    lastTagCache = null
    triggerVisible.value = false
    tab.value = 'runs'
    loadRuns()
  } else {
    ElMessage.error(`触发失败：${res.msg}`)
  }
}

const resultVisible = ref(false)
const resultRun = ref<WorkflowRun | null>(null)
const resultLoading = ref(false)
const refreshing = ref(false)
const runArtifacts = ref<RunArtifact[]>([])
const annotations = ref<{ check: string; item: CheckRunAnnotation }[]>([])
const runErrors = ref('')
const runErrorRaw = ref('')
const runFailed = ref(false)
const downloading = ref<string>('')

const qrVisible = ref(false)
const qrText = ref('')
const qrAltText = ref('')
const qrTitle = ref('')
function showQr(text: string, title: string) {
  if (!text) return
  const effective = accelerateDisplayUrl(text, 'resource')
  qrText.value = effective
  qrAltText.value = effective !== text ? text : ''
  qrTitle.value = title
  qrVisible.value = true
}

const linkVisible = ref(false)
const linkUrl = ref('')
const linkTitle = ref('')
function openLink(url: string, title: string) {
  if (!url) return
  linkUrl.value = url
  linkTitle.value = title
  linkVisible.value = true
}

async function openRunResult(row: WorkflowRun) {
  if (!ctx.value) return
  resultRun.value = row
  resultVisible.value = true
  resultLoading.value = true
  runArtifacts.value = []
  annotations.value = []
  runErrors.value = ''
  runErrorRaw.value = ''
  runFailed.value = row.status === 'completed' && !!row.conclusion && !['success', 'cancelled', 'skipped', 'neutral'].includes(row.conclusion)
  await loadRunResult()
}

/** 加载产物 / 注释 / 异常堆栈（打开与刷新共用） */
async function loadRunResult() {
  if (!ctx.value || !resultRun.value) return
  const row = resultRun.value
  const pat = await withPat()
  const [ar, jr] = await Promise.all([
    listRunArtifacts(pat, ctx.value.owner, ctx.value.repo, row.id),
    listRunJobs(pat, ctx.value.owner, ctx.value.repo, row.id)
  ])
  if (ar.code === 200) runArtifacts.value = ar.data?.artifacts || []
  const anns: { check: string; item: CheckRunAnnotation }[] = []
  if (jr.code === 200 && jr.data) {
    for (const job of jr.data.jobs) {
      const m = job.check_run_url?.match(/\/check-runs\/(\d+)\/?$/)
      if (!m) continue
      const aRes = await listCheckRunAnnotations(pat, ctx.value.owner, ctx.value.repo, Number(m[1]))
      if (aRes.code === 200 && aRes.data) {
        for (const a of aRes.data) anns.push({ check: `${job.name}（${job.status}${job.conclusion ? '/' + job.conclusion : ''}）`, item: a })
      }
    }
  }
  annotations.value = anns
  if (runFailed.value) {
    const logsRes = await getRunLogs(pat, ctx.value.owner, ctx.value.repo, row.id)
    if (logsRes.code === 200 && logsRes.data?.text) {
      const steps = extractFailSteps(logsRes.data.text)
      runErrors.value = steps
        .map(s => (s.job ? `===== ${s.job} =====\n` : '') + errorDisplaySlice(s.raw.split('\n').map(l => l.replace(TS_RE, ''))))
        .join('\n\n')
      runErrorRaw.value = steps.map(s => (s.job ? `===== ${s.job} =====\n` : '') + s.raw).join('\n\n')
    }
  }
  resultLoading.value = false
}

async function refreshRunResult() {
  if (!ctx.value || !resultRun.value || refreshing.value) return
  refreshing.value = true
  try {
    await loadRunResult()
    ElMessage.success('已刷新')
  } finally {
    refreshing.value = false
  }
}

const TS_RE = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z\s*/

/** Gradle/Go/Node 等失败步骤的行内异常块锚点（从这些标记开始展示） */
const BLOCK_INTRO_RE = /^\s*(?:FAILURE:|BUILD FAILED|npm ERR|\* What went wrong:|Caught exception:|Exception:|Caused by:|Traceback\b|--->|Fatal\s*:)/i
const ERROR_ANCHOR_RE = /##\[error\]|^\s*(?:Error|ERROR)\s*:/i

const DISPLAY_MAX = 600

/** 展示/复制用的精简视图：锚定异常块（Gradle 的 FAILURE:/* What went wrong:、Node 的 Error: 栈等），
 *  保留完整错误与堆栈，只裁剪顶部无关的构建进度；省略部分提示可用“下载错误日志”取完整原文。 */
function errorDisplaySlice(lines: string[]): string {
  const full = lines.length
  let start = lines.findIndex(l => BLOCK_INTRO_RE.test(l))
  if (start < 0) start = lines.findIndex(l => ERROR_ANCHOR_RE.test(l))
  if (start < 0) start = Math.max(0, full - 400)
  if (full - start > DISPLAY_MAX) {
    start = full - DISPLAY_MAX
    for (let i = start; i < full; i++) {
      if (BLOCK_INTRO_RE.test(lines[i]) || ERROR_ANCHOR_RE.test(lines[i])) {
        start = i
        break
      }
    }
  }
  const kept = lines.slice(start)
  const head = start > 0 ? `…… 上方 ${start} 行构建进度已省略，完整日志请点“下载错误日志”查看 ………\n\n` : ''
  return head + kept.join('\n')
}

/** 提取失败步骤的完整原文块（保留时间戳与真实栈信息），供展示与下载 */
function extractFailSteps(log: string): { job: string; raw: string }[] {
  if (!log) return []
  const steps: { job: string; raw: string }[] = []
  let jobName = ''
  let stepRaw: string[] = []
  let stepStarted = false
  let failRaw: string[] | null = null
  let failJob = ''

  const isErrorStart = (line: string) =>
    /##\[error\]/.test(line) ||
    /^\s*(?:error|Error)\s*(:|\s*\d)/i.test(line) ||
    /^\s*(?:fatal|Fatal)\s*:/i.test(line) ||
    /^\s*(?:exception|Exception)\s*:/i.test(line) ||
    /^\s*traceback\s*\(most recent call last\)\s*:/i.test(line) ||
    /^\s*npm ERR[\s!#]/i.test(line) ||
    /^\s*\^\^+\s*$/.test(line) ||
    /:\s*error\s+(?:TS|A\d+|-?\d+)/i.test(line)

  const flushFail = () => {
    if (failRaw && failRaw.length) {
      const text = failRaw.join('\n').trim()
      if (text) steps.push({ job: failJob, raw: text })
    }
    failRaw = null
  }

  for (const raw of log.split(/\r?\n/)) {
    const line = raw.replace(TS_RE, '')
    const trim = line.trim()
    if (!trim) continue

    const jobMatch = line.match(/^===== Job #\d+ (.+?) \[(.+)\] =====$/)
    if (jobMatch) {
      flushFail()
      jobName = `${jobMatch[1]} [${jobMatch[2]}]`
      stepRaw = []
      stepStarted = false
      continue
    }

    if (/^##\[group\]/.test(trim)) {
      flushFail()
      stepRaw = [raw]
      stepStarted = true
      continue
    }

    if (stepStarted) stepRaw.push(raw)

    if (isErrorStart(line)) {
      if (!failRaw) {
        failRaw = stepStarted ? stepRaw.slice() : [raw]
        failJob = jobName
      } else failRaw.push(raw)
      continue
    }
    if (failRaw && !/^##\[command\]/.test(line)) failRaw.push(raw)
  }
  flushFail()
  return steps
}

async function copyRunErrors() {
  if (!runErrors.value) return
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(runErrors.value)
      ElMessage.success('异常信息已复制')
    } catch {
      ElMessage.warning('复制失败，请手动复制')
    }
  } else {
    ElMessage.warning('复制失败，请手动复制')
  }
}

function downloadErrorLog() {
  if (!ctx.value || !runErrorRaw.value) return
  const num = resultRun.value?.run_number || ''
  const name = `action-errors-${ctx.value.owner}-${ctx.value.repo}-#${num}.log`
  const blob = new Blob([runErrorRaw.value], { type: 'text/plain' })
  if (
    saveNativeBlob(`log-${Date.now()}`, name, blob, {
      onDone: saved => ElMessage.success(`错误日志已保存到 ${saved.path}`),
      onError: msg => ElMessage.error(`保存失败：${msg}`)
    })
  ) {
    logStore.write({ module: 'action', action: '下载错误日志', detail: `${ctx.value.owner}/${ctx.value.repo} #${num}`, level: 'warning' })
    return
  }
  blobDownload(blob, name)
  logStore.write({ module: 'action', action: '下载错误日志', detail: `${ctx.value.owner}/${ctx.value.repo} #${num}`, level: 'warning' })
  ElMessage.success('错误日志已下载')
}

/**
 * 下载运行产物：与其它下载共用同一执行器，天然支持断点续传。
 * 记录 id 固定为 artifact-{id}（不带时间戳），这样重试才能找回上次的分片。
 */
async function downloadArtifact(art: RunArtifact) {
  if (!ctx.value || downloading.value) return
  downloading.value = art.name
  const recordId = `artifact-${art.id}`
  const filename = `${art.name}.zip`
  const accept = 'application/vnd.github+json'
  const accountId = repoStore.currentAccountId
  // 「我的下载」页据此显示本次产物来自哪次构建（运行 #、工作流、产物名）
  const sourceMeta = {
    source: 'artifact' as const,
    repo: `${ctx.value.owner}/${ctx.value.repo}`,
    runId: resultRun.value?.id,
    runNumber: resultRun.value?.run_number,
    runTitle: resultRun.value ? runTitle(resultRun.value) : undefined,
    artifactName: art.name
  }
  try {
    const pat = await withPat()
    if (!pat) return
    saveDownload({
      id: recordId,
      filename,
      percent: 0,
      status: 'downloading',
      url: art.archive_download_url,
      accept,
      accountId,
      ...sourceMeta
    })
    await executeDownload(
      { id: recordId, url: art.archive_download_url, filename, accept, accountId },
      pat,
      {
        onDone: info => {
          if (info.blob) saveBlob(info.blob, filename)
          void saveDownload({
            id: recordId,
            filename,
            percent: 100,
            status: 'done',
            path: info.path,
            uri: info.uri,
            size: info.total || undefined,
            url: art.archive_download_url,
            accept,
            accountId,
            ...sourceMeta
          })
          ElMessage.success(info.path ? `已保存到 ${info.path}` : `${filename} 下载完成`)
          logStore.write({
            module: 'action',
            action: '下载Artifact',
            detail: `${art.name} @ #${resultRun.value?.run_number || ''}`
          })
        },
        onError: (msg, partial) => {
          void saveDownload({
            id: recordId,
            filename,
            percent:
              partial && partial.total > 0
                ? Math.min(99, Math.round((partial.loaded / partial.total) * 100))
                : 0,
            status: 'error',
            size: partial?.total || undefined,
            loaded: partial?.loaded,
            error: msg,
            url: art.archive_download_url,
            accept,
            accountId,
            ...sourceMeta
          })
          ElMessage.error(`下载失败：${msg}`)
        }
      }
    )
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err || '未知错误')
    ElMessage.error(`下载失败：${msg}`)
  } finally {
    downloading.value = ''
  }
}

function closeRunResult() {
  resultVisible.value = false
  resultRun.value = null
}

async function cancel(row: WorkflowRun) {
  if (!ctx.value) return
  try {
    await ElMessageBox.confirm(`确认取消运行 #${row.run_number}？`, '二次确认', { type: 'warning' })
  } catch {
    return
  }
  const pat = await withPat()
  const res = await cancelRun(pat, ctx.value.owner, ctx.value.repo, row.id)
  if (res.code === 202) {
    ElMessage.success('已提交取消请求')
    logStore.write({ module: 'action', action: '取消流水线', detail: `#${row.run_number} ${row.display_title || row.name}`, level: 'warning' })
    loadRuns()
  } else {
    ElMessage.error(`取消失败：${res.msg}`)
  }
}

async function rerun(row: WorkflowRun) {
  if (!ctx.value) return
  const pat = await withPat()
  const res = await rerunRun(pat, ctx.value.owner, ctx.value.repo, row.id)
  if (res.code === 201 || res.code === 200) {
    ElMessage.success('已重新运行')
    logStore.write({ module: 'action', action: '重新运行流水线', detail: `#${row.run_number} ${row.display_title || row.name}`, level: 'warning' })
    loadRuns()
  } else {
    ElMessage.error(`重跑失败：${res.msg}`)
  }
}

/* 实时流式日志：轮询拉取合并 Job 日志（同时带回 Job/步骤，用于顶部“当前步骤”） */
async function openLogs(row: WorkflowRun) {
  logsRun.value = row
  logsText.value = ''
  logsJobs.value = []
  logsVisible.value = true
  logsRunning.value = true
  await pullLogs()
  logsTimer = window.setInterval(pullLogs, 3000)
}

async function pullLogs() {
  if (!ctx.value || !logsRun.value) return
  const pat = await withPat()
  const res = await getRunLogs(pat, ctx.value.owner, ctx.value.repo, logsRun.value.id)
  if (res.code === 200 && res.data) {
    logsText.value = res.data.text || ''
    logsJobs.value = res.data.jobs || []
    nextTick(() => {
      if (logsRef.value) logsRef.value.scrollTop = logsRef.value.scrollHeight
    })
  }
  const runRes = await listRuns(pat, ctx.value.owner, ctx.value.repo, undefined)
  if (runRes.code === 200) {
    const cur = (runRes.data?.workflow_runs || []).find(r => r.id === logsRun.value?.id)
    if (cur) {
      logsRun.value = cur
      logsRunning.value = cur.status !== 'completed'
      if (cur.status === 'completed' && logsTimer) {
        window.clearInterval(logsTimer)
        logsTimer = undefined
      }
    }
  }
}

function closeLogs() {
  logsVisible.value = false
  logsJobs.value = []
  if (logsTimer) {
    window.clearInterval(logsTimer)
    logsTimer = undefined
  }
}

/* ---------- 执行进度（GitHub Actions 风格 Job/步骤面板，3 秒实时轮询） ---------- */
const stepsVisible = ref(false)
const stepsRun = ref<WorkflowRun | null>(null)
const stepsJobs = ref<RunJob[]>([])
const stepsLoading = ref(false)
let stepsPulling = false
let stepsTimer: number | undefined

const stepsLive = computed(() => !!stepsRun.value && stepsRun.value.status !== 'completed')

async function openSteps(row: WorkflowRun) {
  stepsRun.value = row
  stepsJobs.value = []
  stepsLoading.value = true
  stepsVisible.value = true
  stopStepsTimer()
  await pullSteps()
  stepsLoading.value = false
  if (stepsLive.value) stepsTimer = window.setInterval(pullSteps, 3000)
}

async function pullSteps() {
  if (!ctx.value || !stepsRun.value || stepsPulling) return
  stepsPulling = true
  const runId = stepsRun.value.id
  const pat = await withPat()
  try {
    const [jr, rr] = await Promise.all([
      listRunJobs(pat, ctx.value.owner, ctx.value.repo, runId),
      getWorkflowRun(pat, ctx.value.owner, ctx.value.repo, runId)
    ])
    if (jr.code === 200 && jr.data) stepsJobs.value = jr.data.jobs || []
    if (rr.code === 200 && rr.data) {
      stepsRun.value = rr.data
      // 同步列表行状态与内联进度
      const i = runs.value.findIndex(r => r.id === rr.data!.id)
      if (i >= 0) runs.value[i] = rr.data
      if (rr.data.status === 'completed') {
        delete runProgress.value[rr.data.id]
        stopStepsTimer()
      }
    }
  } finally {
    stepsPulling = false
  }
}

function stopStepsTimer() {
  if (stepsTimer) {
    window.clearInterval(stepsTimer)
    stepsTimer = undefined
  }
}

// 关闭进度面板（按钮 / 弹层关闭）时停止轮询，面板数据留待下次打开时重置
watch(stepsVisible, v => {
  if (!v) stopStepsTimer()
})

/* 在线编辑 Workflow yml */
async function openEditor(w: Workflow) {
  if (!ctx.value) return
  const pat = await withPat()
  const res = await getWorkflowFileContent(pat, ctx.value.owner, ctx.value.repo, w.path, repoStore.currentRepo?.default_branch || 'main')
  if (res.code !== 200 || !res.data) {
    ElMessage.error(`读取失败：${res.msg}`)
    return
  }
  editorWorkflowId.value = w.id
  editorPath.value = w.path
  editorSha.value = res.data.sha
  editorContent.value = res.data.content ? base64ToUtf8(res.data.content) : ''
  commitMessage.value = `Update ${w.path}`
  editorVisible.value = true
}

async function saveWorkflowYml() {
  if (!ctx.value) return
  if (!commitMessage.value.trim()) {
    ElMessage.warning('请输入提交信息')
    return
  }
  saving.value = true
  const pat = await withPat()
  const res = await saveWorkflowFile(
    pat,
    ctx.value.owner,
    ctx.value.repo,
    editorPath.value,
    editorContent.value,
    editorSha.value,
    commitMessage.value.trim(),
    repoStore.currentRepo?.default_branch || 'main'
  )
  saving.value = false
  if (res.code === 200) {
    ElMessage.success('Workflow 已保存并直接提交到远程仓库')
    logStore.write({ module: 'action', action: '保存Workflow文件', detail: `${ctx.value.owner}/${ctx.value.repo} ${editorPath.value}`, level: 'warning' })
    editorVisible.value = false
    loadWorkflows()
  } else {
    ElMessage.error(`保存失败：${res.msg}`)
  }
}

watch(autoRefresh, v => {
  if (v) refreshTimer = window.setInterval(loadRuns, 5000)
  else if (refreshTimer) window.clearInterval(refreshTimer)
})

watch(() => [repoStore.currentRepoFullName, repoStore.currentRepo?.id, accountStore.activeId], () => {
  runProgress.value = {}
  lastProgressAt = 0
  runTags.value = {}
  releaseCache = null
  jobsCache.clear()
  lastTagCache = null
  lastReleaseTag.value = ''
  resetRunsPaging()
  loadWorkflows()
  loadRuns()
  if (tab.value === 'vars') loadVars()
})

/* ---------- 深链：/action?run=N 自动打开运行结果（「打开链接」入口使用） ---------- */
let deepRunConsumed = false
async function handleRunQuery() {
  const v = String(route.query.run || '')
  if (!v) {
    deepRunConsumed = false
    return
  }
  if (deepRunConsumed || !ctx.value) return
  deepRunConsumed = true
  router.replace({ query: {} }).catch(() => {})
  await nextTick()
  const n = Number(v)
  if (!(n > 0)) return
  const c = ctx.value
  const pat = await withPat()
  const res = await getWorkflowRun(pat, c.owner, c.repo, n)
  if (res.code === 200 && res.data) {
    // 运行中 → 进度面板（看执行到哪一步）；已结束 → 产物 / 异常结果
    if (res.data.status !== 'completed') openSteps(res.data)
    else openRunResult(res.data)
  } else ElMessage.error(`运行记录获取失败：${res.msg}`)
}
watch(() => route.query.run, handleRunQuery)
onMounted(() => {
  loadWorkflows()
  loadRuns()
  handleRunQuery()
})
onBeforeUnmount(() => {
  closeLogs()
  stopStepsTimer()
  if (refreshTimer) window.clearInterval(refreshTimer)
})
</script>

<style scoped>
.mono {
  font-family: Consolas, monospace;
}
.load-more {
  margin-top: 12px;
  text-align: center;
}
.action-tabs {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  padding: 14px;
}
.runs-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.vars-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.ann-msg {
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-main);
  white-space: pre-wrap;
  word-break: break-word;
}
/* 运行记录「发布tag」列 */
.tag-none {
  color: var(--text-secondary);
  opacity: 0.5;
}
.trigger-tip {
  width: 100%;
  margin-top: 2px;
  cursor: pointer;
}
.trigger-tip:hover {
  color: var(--color-primary);
}
.m-tip {
  padding: 4px 16px 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-secondary);
  cursor: pointer;
}
.m-tip b {
  color: var(--color-primary);
}
.m-rel {
  margin-top: 4px;
}
.form-tip {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 20px;
}
.logs-box {
  background: #0d1117;
  color: #c9d1d9;
  padding: 12px;
  border-radius: 6px;
  height: 56vh;
  overflow: auto;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
.err-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.err-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.error-box {
  background: #2b1a1a;
  color: #ffb4b4;
  border: 1px solid #7a2f2f;
  padding: 12px;
  border-radius: 6px;
  max-height: 300px;
  overflow: auto;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
  margin-bottom: 10px;
}
:deep(.yml-editor textarea) {
  font-family: Consolas, monospace;
  font-size: 13px;
  line-height: 1.6;
}
/* 运行列表内联步骤进度 */
.run-prog {
  margin-top: 6px;
}
.run-prog-bar,
.m-prog-bar {
  height: 4px;
  background: var(--bg-page);
  border: 1px solid var(--border-color);
  border-radius: 2px;
  overflow: hidden;
}
.run-prog-bar i,
.m-prog-bar i {
  display: block;
  height: 100%;
  background: var(--color-primary);
  transition: width 0.4s ease;
}
.run-prog-txt {
  display: flex;
  gap: 6px;
  font-size: 11px;
  line-height: 16px;
  color: var(--text-secondary);
}
.run-prog-txt span {
  flex: none;
  font-variant-numeric: tabular-nums;
}
.run-prog-txt em {
  font-style: normal;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.m-prog {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--color-primary);
}
.m-prog-bar {
  flex: none;
  width: 52px;
}
.m-prog-txt {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 日志面板顶部“当前步骤”实时提示 */
.logs-now {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  margin-bottom: 8px;
  border-radius: 6px;
  font-size: 12px;
  background: rgba(0, 148, 88, 0.1);
  border: 1px solid rgba(0, 148, 88, 0.35);
}
.logs-now.is-done {
  background: var(--bg-page);
  border-color: var(--border-color);
  color: var(--text-secondary);
}
.logs-now-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-primary);
  animation: logs-pulse 1s ease-in-out infinite alternate;
}
.logs-now.is-done .logs-now-dot {
  background: var(--text-secondary);
  animation: none;
}
.logs-now-label {
  flex: none;
  color: var(--text-secondary);
}
.logs-now-val {
  font-weight: 600;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@keyframes logs-pulse {
  from {
    opacity: 0.35;
  }
  to {
    opacity: 1;
  }
}
/* 移动端日志弹层：给“当前步骤”让出高度 */
.m-logs {
  height: 52vh;
}
/* 执行进度面板外框 */
.el-dialog__footer .el-tag {
  margin-right: 8px;
}
.steps-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}
.steps-head-sub {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.steps-live {
  font-size: 12px;
  color: var(--color-primary);
  margin-bottom: 8px;
}
.steps-live.is-done {
  color: var(--text-secondary);
}
.steps-scroll {
  max-height: 56vh;
  overflow: auto;
  padding-right: 4px;
}
/* 运行列表中的标题：默认单行省略，悬停看完整 title，点击打开完整描述弹窗 */
.run-title-text {
  display: inline-block;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
  cursor: pointer;
}
.run-title-text:hover {
  color: var(--color-primary);
  text-decoration: underline;
}
.run-detail-label {
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 6px;
}
.run-detail-title {
  font-size: 14px;
  line-height: 1.65;
  color: var(--text-main);
  white-space: pre-wrap;
  word-break: break-word;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-page);
  margin-bottom: 14px;
}
.run-detail-desc {
  margin-bottom: 4px;
}
</style>
