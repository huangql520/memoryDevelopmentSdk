/**
 * 内存监控工具
 * 用于检测内存泄漏和性能问题（主要在 PC 上调试，模拟手机环境）
 */
declare const getCurrentPages: any; // 临时声明，TS 不报错

interface MemoryInfo {
    usedJSHeapSize: number
    totalJSHeapSize: number
    jsHeapSizeLimit: number
}

class MemoryMonitor {
    private static instance: MemoryMonitor
    private memoryLogs: Map<number, MemoryInfo> = new Map()
    private intervalId: any = null
    private lastMemoryMB: number = 0
    private peakThresholdMB: number = 20 // 峰值变化阈值（MB）
    private appStartTime: number = Date.now() // 应用启动时间
    private currentPage: string = 'unknown' // 当前页面
    private pageHistory: Map<number, string> = new Map() // 页面历史记录
    private memoryPageLogs: Map<number, string> = new Map() // 内存记录时的页面信息

    // 模拟手机内存上限（默认 300MB）
    private SIMULATED_LIMIT_MB = 300

    // DOM 显示相关
    private displayElement: HTMLElement | null = null
    private isDisplayVisible: boolean = false
    private shouldShowDisplay: boolean = false

    static getInstance(): MemoryMonitor {
        if (!MemoryMonitor.instance) {
            MemoryMonitor.instance = new MemoryMonitor()
        }
        return MemoryMonitor.instance
    }

    /**
     * 开始监控内存使用情况
     * @param intervalMs 监控间隔（毫秒，默认2秒）
     * @param simulatedLimitMB 模拟手机内存上限（默认 300MB）
     * @param peakThresholdMB 峰值变化阈值（MB，默认20MB）
     * @param showDisplay 是否显示DOM面板（开发环境默认true）
     */
    startMonitoring(intervalMs: number = 2000, simulatedLimitMB: number = 300, peakThresholdMB: number = 20, showDisplay: boolean = true) {
        if (this.intervalId) {
            clearInterval(this.intervalId)
        }
        this.SIMULATED_LIMIT_MB = simulatedLimitMB
        this.peakThresholdMB = peakThresholdMB
        this.appStartTime = Date.now() // 重置启动时间

        // 存储显示设置，在第一次采集时创建DOM
        this.shouldShowDisplay = showDisplay && process.env.NODE_ENV === 'development'

        this.intervalId = setInterval(() => {
            this.logMemoryUsage()
        }, intervalMs)

        console.log(`🔍 内存监控已启动（采样间隔: ${intervalMs}ms，模拟上限: ${this.SIMULATED_LIMIT_MB}MB，峰值阈值: ${peakThresholdMB}MB）`)
        if (this.shouldShowDisplay) {
            console.log('📱 DOM面板将在首次采集到内存数据时创建')
        }
    }

    /**
     * 设置当前页面
     * @param pageName 页面名称
     */
    setCurrentPage(pageName: string) {
        this.currentPage = pageName
        // 记录页面变化历史
        this.pageHistory.set(Date.now(), pageName)

        // 只保留最近100条页面记录
        if (this.pageHistory.size > 100) {
            const oldestKey = Math.min(...this.pageHistory.keys())
            this.pageHistory.delete(oldestKey)
        }
    }

    /**
     * 获取应用运行时长（分钟）
     */
    private getAppRuntimeMinutes(): number {
        return Math.round((Date.now() - this.appStartTime) / 1000 / 60)
    }

    /**
     * 获取应用运行时长（秒）
     */
    private getAppRuntimeSeconds(): number {
        return Math.round((Date.now() - this.appStartTime) / 1000)
    }

    /**
     * 格式化运行时长显示
     */
    private formatRuntime(): string {
        const totalSeconds = this.getAppRuntimeSeconds()
        const minutes = Math.floor(totalSeconds / 60)
        const seconds = totalSeconds % 60
        return `${minutes}分${seconds}秒`
    }

    /**
     * 获取当前页面信息
     */
    private getCurrentPageInfo(): string {
        // 尝试从不同来源获取页面信息
        if (typeof window !== 'undefined') {
            // 浏览器环境
            if (window.location) {
                const pagePath = window.location.pathname || window.location.href
                if (pagePath !== this.currentPage) {
                    this.currentPage = pagePath
                    // 记录页面变化
                    this.pageHistory.set(Date.now(), pagePath)
                }
                return pagePath
            }
            // uni-app 环境
            if (typeof getCurrentPages === 'function') {
                const pages = getCurrentPages()
                if (pages.length > 0) {
                    const currentPage = pages[pages.length - 1]
                    const pageRoute = (currentPage as any).route || (currentPage as any).$page?.route || 'unknown'
                    if (pageRoute !== this.currentPage) {
                        this.currentPage = pageRoute
                        // 记录页面变化
                        this.pageHistory.set(Date.now(), pageRoute)
                    }
                    return pageRoute
                }
            }
        }
        return this.currentPage
    }

    /**
     * 获取指定时间点的页面信息
     * @param timestamp 时间戳
     */
    private getPageAtTime(timestamp: number): string {
        // 优先从内存记录时的页面信息中获取
        if (this.memoryPageLogs.has(timestamp)) {
            return this.memoryPageLogs.get(timestamp) || 'unknown'
        }

        // 如果没有精确匹配，查找最接近的页面记录
        const pageKeys = Array.from(this.pageHistory.keys()).sort()
        let closestPage = this.currentPage

        for (let i = 0; i < pageKeys.length; i++) {
            if (pageKeys[i] <= timestamp) {
                closestPage = this.pageHistory.get(pageKeys[i]) || this.currentPage
            } else {
                break
            }
        }

        return closestPage
    }

    /**
     * 停止监控
     */
    stopMonitoring() {
        if (this.intervalId) {
            clearInterval(this.intervalId)
            this.intervalId = null
        }
        this.removeDisplayElement()
        console.log('⏹️ 内存监控已停止')
    }

    /**
     * 创建DOM显示元素
     */
    private createDisplayElement() {
        if (typeof window === 'undefined' || this.displayElement) {
            return
        }

        // 创建主容器
        const container = document.createElement('div')
        container.id = 'memory-monitor-display'
        container.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 9999;
            background: rgba(0, 0, 0, 0.8);
            color: #fff;
            font-family: 'Courier New', monospace;
            font-size: 14px;
            border-radius: 6px;
            padding: 8px 12px;
           
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255, 255, 255, 0.1);
            user-select: none;
            cursor: move;
            transition: all 0.3s ease;
        `

        // 创建内容区域
        const content = document.createElement('div')
        content.id = 'memory-monitor-content'
        content.style.cssText = `
            text-align: center;
            font-weight: bold;
        `

        // 添加到页面
        container.appendChild(content)
        document.body.appendChild(container)
        this.displayElement = container
        this.isDisplayVisible = true

        // 添加拖拽功能
        this.addDragFunctionality(container, container)

     
    }

    /**
     * 移除DOM显示元素
     */
    private removeDisplayElement() {
        if (this.displayElement && this.displayElement.parentNode) {
            // 清理拖拽事件监听器
            const dragListeners = (this.displayElement as any)._dragListeners
            if (dragListeners) {
                // 清理鼠标事件
                dragListeners.handle.removeEventListener('mousedown', dragListeners.onMouseDown)
                document.removeEventListener('mousemove', dragListeners.onMouseMove)
                document.removeEventListener('mouseup', dragListeners.onMouseUp)
                
                // 清理触摸事件
                dragListeners.handle.removeEventListener('touchstart', dragListeners.onTouchStart)
                document.removeEventListener('touchmove', dragListeners.onTouchMove)
                document.removeEventListener('touchend', dragListeners.onTouchEnd)
            }
            
            this.displayElement.parentNode.removeChild(this.displayElement)
            this.displayElement = null
            this.isDisplayVisible = false
        }
    }


    /**
     * 添加拖拽功能（支持移动端触摸）
     */
    private addDragFunctionality(element: HTMLElement, handle: HTMLElement) {
        let isDragging = false
        let startX = 0
        let startY = 0
        let startLeft = 0
        let startTop = 0

        // 设置拖拽句柄样式
        handle.style.cursor = 'move'
        handle.style.userSelect = 'none'
        handle.style.touchAction = 'none' // 禁用默认触摸行为

        // 开始拖拽
        const startDrag = (clientX: number, clientY: number) => {
            isDragging = true
            startX = clientX
            startY = clientY
            const rect = element.getBoundingClientRect()
            startLeft = rect.left
            startTop = rect.top
            
            // 添加拖拽时的样式
            element.style.transition = 'none'
            
            // 添加拖拽状态类名，用于CSS选择器
            element.classList.add('memory-monitor-dragging')
        }

        // 拖拽移动
        const dragMove = (clientX: number, clientY: number) => {
            if (!isDragging) return

            const deltaX = clientX - startX
            const deltaY = clientY - startY

            element.style.left = (startLeft + deltaX) + 'px'
            element.style.top = (startTop + deltaY) + 'px'
            element.style.right = 'auto'
        }

        // 结束拖拽
        const endDrag = () => {
            if (isDragging) {
                isDragging = false
                // 恢复过渡效果
                element.style.transition = 'all 0.3s ease'
                // 移除拖拽状态类名
                element.classList.remove('memory-monitor-dragging')
            }
        }

        // 鼠标事件（桌面端）
        const onMouseDown = (e: MouseEvent) => {
            // 只有左键点击才开始拖拽
            if (e.button === 0) {
                startDrag(e.clientX, e.clientY)
                // 只阻止默认行为，不阻止事件冒泡
                e.preventDefault()
            }
        }

        const onMouseMove = (e: MouseEvent) => {
            if (isDragging) {
                dragMove(e.clientX, e.clientY)
                e.preventDefault()
            }
        }

        const onMouseUp = (e: MouseEvent) => {
            if (isDragging) {
                endDrag()
                e.preventDefault()
            }
        }

        // 触摸事件（移动端）
        const onTouchStart = (e: TouchEvent) => {
            if (e.touches.length === 1) {
                const touch = e.touches[0]
                startDrag(touch.clientX, touch.clientY)
                // 只阻止默认行为，不阻止事件冒泡
                e.preventDefault()
            }
        }

        const onTouchMove = (e: TouchEvent) => {
            if (isDragging && e.touches.length === 1) {
                const touch = e.touches[0]
                dragMove(touch.clientX, touch.clientY)
                e.preventDefault()
            }
        }

        const onTouchEnd = (e: TouchEvent) => {
            if (isDragging) {
                endDrag()
                e.preventDefault()
            }
        }

        // 绑定事件
        handle.addEventListener('mousedown', onMouseDown)
        handle.addEventListener('touchstart', onTouchStart)
        document.addEventListener('mousemove', onMouseMove)
        document.addEventListener('touchmove', onTouchMove, { passive: false })
        document.addEventListener('mouseup', onMouseUp)
        document.addEventListener('touchend', onTouchEnd)

        // 存储事件监听器以便后续清理
        ;(element as any)._dragListeners = {
            onMouseDown,
            onMouseMove,
            onMouseUp,
            onTouchStart,
            onTouchMove,
            onTouchEnd,
            handle
        }
    }

    /**
     * 更新DOM显示内容
     */
    private updateDisplayContent(usedMB: number, totalMB: number, usagePercent: number, warningLevel: string, message: string) {
        if (!this.displayElement || !this.isDisplayVisible) {
            return
        }

        const content = this.displayElement.querySelector('#memory-monitor-content')
        if (!content) return

        // 根据警告级别设置颜色
        let statusColor = '#4CAF50' // 正常 - 绿色
        
        switch (warningLevel) {
            case 'danger':
                statusColor = '#F44336' // 危险 - 红色
                break
            case 'warning':
                statusColor = '#FF9800' // 警告 - 橙色
                break
            case 'caution':
                statusColor = '#FFC107' // 注意 - 黄色
                break
            case 'peak':
                statusColor = '#9C27B0' // 峰值 - 紫色
                break
        }

        // content.innerHTML = `
        //     <div style="color: ${statusColor};">
        //         ${usedMB}MB / ${this.SIMULATED_LIMIT_MB}MB
        //     </div>
        //     <div style="color: ${statusColor}; font-size: 12px; margin-top: 2px;">
        //         ${usagePercent}%
        //     </div>
        // `
        content.innerHTML = `
        <div style="color: ${statusColor};">
            ${usedMB}MB  ${usagePercent}%  
        </div>
      
    `
    }

    /**
     * 记录当前内存使用情况
     */
    private async logMemoryUsage() {
        const timestamp = Date.now()

        let usedMB = 0
        let totalMB = 0
        let limitMB = this.SIMULATED_LIMIT_MB
        let usagePercent = 0

        try {
            // 桌面 Chrome 才能获取 performance.memory
            if ("memory" in performance) {
                const memory = (performance as any).memory as MemoryInfo
                usedMB = Math.round(memory.usedJSHeapSize / 1024 / 1024)
                totalMB = Math.round(memory.totalJSHeapSize / 1024 / 1024)

                usagePercent = Math.round((usedMB / limitMB) * 100)

                // 使用Map存储，自动去重时间戳
                this.memoryLogs.set(timestamp, memory)

                // 同时记录当前页面信息
                const currentPage = this.getCurrentPageInfo()
                this.memoryPageLogs.set(timestamp, currentPage)
            } else {
                console.warn("⚠️ 当前环境不支持 JS 内存检测，仅支持 PC Chrome")
                return
            }
        } catch (err) {
            console.error("内存检测失败：", err)
            return
        }

        // 只保留最近100条记录，使用Map的size属性
        if (this.memoryLogs.size > 100) {
            const oldestKey = Math.min(...this.memoryLogs.keys())
            this.memoryLogs.delete(oldestKey)
            this.memoryPageLogs.delete(oldestKey)
        }

        // 检测峰值变化（跳过第一次检测，因为这是基准值）
        const memoryChange = this.lastMemoryMB === 0 ? 0 : Math.abs(usedMB - this.lastMemoryMB)
        const isPeakChange = this.lastMemoryMB !== 0 && memoryChange >= this.peakThresholdMB

        // 状态判断
        let warningLevel = "normal"
        let emoji = "🟢"
        let message = "正常！内存使用率健康，无需担心！"
        let shouldLog = false

        if (usagePercent >= 80) {
            warningLevel = "danger"
            emoji = "🚨"
            message = "危险！内存使用率过高，立即处理！"
            shouldLog = true
        } else if (usagePercent >= 60) {
            warningLevel = "warning"
            emoji = "⚠️"
            message = "警告！内存使用率较高，需要优化！"
            shouldLog = true
        } else if (usagePercent >= 40) {
            warningLevel = "caution"
            emoji = "🟡"
            message = "注意！内存使用率中等，开始监控！"
            shouldLog = false
        }

        // 峰值变化检测
        if (isPeakChange) {
            shouldLog = true
            if (warningLevel === "normal") {
                warningLevel = "peak"
                emoji = "📈"
                message = `峰值变化！内存使用变化 ${memoryChange}MB，可能存在大量对象创建`
            }
        }

        // 更新DOM显示（开发环境）
        if (this.isDisplayVisible) {
            this.updateDisplayContent(usedMB, totalMB, usagePercent, warningLevel, message)
        } else if (this.shouldShowDisplay && !this.displayElement) {
            // 第一次采集到数据时创建DOM元素
            this.createDisplayElement()
            this.updateDisplayContent(usedMB, totalMB, usagePercent, warningLevel, message)
        }

        // 只在需要时打印日志
        if (shouldLog) {
            const logMethod =
                warningLevel === "danger" ? "error" :
                    warningLevel === "warning" ? "warn" :
                        warningLevel === "peak" ? "warn" :
                            "log"

            const runtimeFormatted = this.formatRuntime()
            const currentPage = this.getCurrentPageInfo()

            const logData: any = {
                used: `${usedMB}MB`,
                total: `${totalMB}MB`,
                limit: `${limitMB}MB (模拟手机上限)`,
                usage: `${usagePercent}%`,
                status: message,
                level: warningLevel,
                runtime: runtimeFormatted,
                page: currentPage
            }

            if (isPeakChange) {
                logData.change = `+${memoryChange}MB`
                logData.timestamp = new Date(timestamp).toLocaleTimeString()
            }

            console[logMethod](`${emoji} 内存使用情况:`, logData)

            // 内存过高时自动生成详细报告
            if (warningLevel === "danger" || warningLevel === "warning") {
                const reportTitle = warningLevel === "danger" ? '🚨 内存危险 - 自动生成详细报告' : '⚠️ 内存警告 - 自动生成详细报告'
                console.group(reportTitle)
                this.generateDetailedReport(warningLevel)
                console.groupEnd()
            }
        }

        // 更新上次内存值
        this.lastMemoryMB = usedMB
    }

    /**
     * 获取内存使用趋势
     */
    getMemoryTrend() {
        if (this.memoryLogs.size < 2) {
            return { trend: 'insufficient_data', message: '数据不足，无法分析趋势' }
        }

        const sortedKeys = Array.from(this.memoryLogs.keys()).sort()
        const first = this.memoryLogs.get(sortedKeys[0])!
        const last = this.memoryLogs.get(sortedKeys[sortedKeys.length - 1])!

        if (first.usedJSHeapSize === 0) {
            return { trend: 'insufficient_data', message: '初始内存为0，无法分析趋势' }
        }

        const growth = last.usedJSHeapSize - first.usedJSHeapSize
        const growthPercent = (growth / first.usedJSHeapSize) * 100

        if (growthPercent > 10) {
            return {
                trend: 'increasing',
                message: `内存使用增长 ${growthPercent.toFixed(2)}%，可能存在内存泄漏`,
                growth: `${Math.round(growth / 1024 / 1024)}MB`
            }
        } else if (growthPercent < -5) {
            return {
                trend: 'decreasing',
                message: `内存使用减少 ${Math.abs(growthPercent).toFixed(2)}%`,
                growth: `${Math.round(growth / 1024 / 1024)}MB`
            }
        } else {
            return {
                trend: 'stable',
                message: `内存使用稳定，变化 ${growthPercent.toFixed(2)}%`,
                growth: `${Math.round(growth / 1024 / 1024)}MB`
            }
        }
    }

    /**
     * 生成内存报告
     */
    generateReport() {
        const trend = this.getMemoryTrend()
        const sortedKeys = Array.from(this.memoryLogs.keys()).sort()
        const currentMemory = sortedKeys.length > 0 ? this.memoryLogs.get(sortedKeys[sortedKeys.length - 1]) : null

        console.group('📋 内存监控报告')
        console.log('当前内存使用:', currentMemory ? {
            used: `${Math.round(currentMemory.usedJSHeapSize / 1024 / 1024)}MB`,
            total: `${Math.round(currentMemory.totalJSHeapSize / 1024 / 1024)}MB`,
            limit: `${this.SIMULATED_LIMIT_MB}MB (模拟手机上限)`
        } : '无数据')

        console.log('内存趋势:', trend.message)
        console.groupEnd()

        return {
            currentMemory,
            trend
        }
    }

    /**
     * 生成详细报告（包含运行时长、页面信息、峰值变化等）
     * @param level 报告级别：'warning' | 'danger'
     */
    generateDetailedReport(level: 'warning' | 'danger' = 'warning') {
        const trend = this.getMemoryTrend()
        const sortedKeys = Array.from(this.memoryLogs.keys()).sort()
        const currentMemory = sortedKeys.length > 0 ? this.memoryLogs.get(sortedKeys[sortedKeys.length - 1]) : null
        const peakChanges = this.getPeakChanges()
        const runtimeFormatted = this.formatRuntime()
        const currentPage = this.getCurrentPageInfo()

        // 根据级别选择不同的日志方法和图标
        const logMethod = level === 'danger' ? 'error' : 'warn'
        const statusIcon = level === 'danger' ? '🚨' : '⚠️'

        const currentUsedMB = currentMemory ? Math.round(currentMemory.usedJSHeapSize / 1024 / 1024) : 0
        const currentTotalMB = currentMemory ? Math.round(currentMemory.totalJSHeapSize / 1024 / 1024) : 0
        const currentUsagePercent = Math.round((currentUsedMB / this.SIMULATED_LIMIT_MB) * 100)

        console[logMethod](`${statusIcon} 应用运行状态:`, {
            // 应用运行信息
            runtime: runtimeFormatted,
            currentPage: currentPage,
            startTime: new Date(this.appStartTime).toLocaleString(),
            // 当前内存状态
            memory: {
                used: `${currentUsedMB}MB`,
                total: `${currentTotalMB}MB`,
                limit: `${this.SIMULATED_LIMIT_MB}MB (模拟手机上限)`,
                usage: `${currentUsagePercent}%`,
                status: level === 'danger' ? '危险' : '警告'
            }
        })

        console[logMethod](`${statusIcon} 内存趋势分析:`, trend.message)

        if (peakChanges.length > 0) {
            console[logMethod](`${statusIcon} 峰值变化记录:`, peakChanges.map(change => ({
                time: change.timeFromStart,
                runtime: change.runtimeFromStart,
                page: change.page,
                change: `${change.change > 0 ? '+' : ''}${change.change}MB`,
                memory: `${change.memory}MB`
            })))
        } else {
            console.log('✅ 无显著峰值变化')
        }

        // 所有内存采样记录
        const recentLogs = sortedKeys.map(key => {
            const memory = this.memoryLogs.get(key)!
            const page = this.memoryPageLogs.get(key) || 'unknown'

            // 计算从应用启动到该记录的时间
            const runtimeFromStartMs = key - this.appStartTime
            const runtimeMinutes = Math.floor(runtimeFromStartMs / 1000 / 60)
            const runtimeSeconds = Math.floor((runtimeFromStartMs % (1000 * 60)) / 1000)
            const runtimeFromStart = `${runtimeMinutes}分${runtimeSeconds}秒`

            return {
                time: new Date(key).toLocaleTimeString(),
                runtime: runtimeFromStart,
                page: page,
                used: `${Math.round(memory.usedJSHeapSize / 1024 / 1024)}MB`
            }
        })
        console[logMethod](`${statusIcon} 内存采样记录:`, recentLogs)

        // 添加保存数据提示
        console.log('💾 保存数据命令: memoryMonitor.saveDataToFile()')
        console.log('📊 可视化命令: 打开 memory-data/index.html 查看图表')

        return {
            runtime: runtimeFormatted,
            currentPage,
            currentMemory,
            trend,
            peakChanges,
            recentLogs,
            level
        }
    }

    /**
     * 保存数据到JSON文件
     */
    async saveDataToFile() {
        try {
            const sortedKeys = Array.from(this.memoryLogs.keys()).sort()
            const data = sortedKeys.map(key => {
                const memory = this.memoryLogs.get(key)!
                const page = this.memoryPageLogs.get(key) || 'unknown'
                const usedMB = Math.round(memory.usedJSHeapSize / 1024 / 1024)
                const totalMB = Math.round(memory.totalJSHeapSize / 1024 / 1024)
                
                // 计算从应用启动到该记录的时间
                const runtimeFromStartMs = key - this.appStartTime
                const runtimeMinutes = Math.floor(runtimeFromStartMs / 1000 / 60)
                const runtimeSeconds = Math.floor((runtimeFromStartMs % (1000 * 60)) / 1000)
                const runtimeFromStart = `${runtimeMinutes}:${runtimeSeconds.toString().padStart(2, '0')}`
                
                return {
                    timestamp: key,
                    time: new Date(key).toLocaleTimeString(),
                    runtime: runtimeFromStart,
                    page: page,
                    used: usedMB,
                    total: totalMB,
                    usage: Math.round((usedMB / this.SIMULATED_LIMIT_MB) * 100)
                }
            })

            const sessionData = {
                sessionId: this.generateSessionId(),
                startTime: this.appStartTime,
                endTime: Date.now(),
                duration: this.formatRuntime(),
                totalSamples: data.length,
                peakChanges: this.getPeakChanges(),
                trend: this.getMemoryTrend(),
                data: data,
                config: {
                    simulatedLimitMB: this.SIMULATED_LIMIT_MB,
                    peakThresholdMB: this.peakThresholdMB
                }
            }

            // 在浏览器环境中，使用下载方式保存文件
            if (typeof window !== 'undefined') {
                const blob = new Blob([JSON.stringify(sessionData, null, 2)], { type: 'application/json' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `memory-data-${sessionData.sessionId}.json`
                document.body.appendChild(a)
                a.click()
                document.body.removeChild(a)
                URL.revokeObjectURL(url)
                
                console.log(`💾 内存数据已保存: memory-data-${sessionData.sessionId}.json`)
                console.log(`📊 包含 ${data.length} 个采样点，运行时长 ${sessionData.duration}`)
            }

            return sessionData
        } catch (error) {
            console.error('保存数据失败:', error)
            return null
        }
    }

    /**
     * 生成会话ID
     */
    private generateSessionId(): string {
        const now = new Date()
        const dateStr = now.toISOString().slice(0, 19).replace(/[-:T]/g, '')
        const randomStr = Math.random().toString(36).substr(2, 6)
        return `${dateStr}_${randomStr}`
    }

    /**
     * 判断是否需要保存数据
     * 只要有数据记录就保存
     */
    shouldSaveData(): boolean {
        // 只要有数据记录就保存
        return this.memoryLogs.size > 0
    }

    /**
     * 清理监控数据
     */
    clearLogs() {
        this.memoryLogs.clear()
        this.memoryPageLogs.clear()
        this.pageHistory.clear()
        this.lastMemoryMB = 0
        this.appStartTime = Date.now() // 重置启动时间
        console.log('🧹 监控数据已清理')
    }

    /**
     * 手动显示DOM面板
     */
    showDisplay() {
        if (process.env.NODE_ENV === 'development') {
            this.createDisplayElement()
        }
    }

    /**
     * 手动隐藏DOM面板
     */
    hideDisplay() {
        this.removeDisplayElement()
    }

    /**
     * 切换DOM面板显示状态
     */
    toggleDisplayPanel() {
        if (this.isDisplayVisible) {
            this.hideDisplay()
        } else {
            this.showDisplay()
        }
    }

    /**
     * 获取峰值变化记录
     */
    getPeakChanges() {
        const changes: Array<{
            timestamp: number;
            change: number;
            memory: number;
            runtimeFromStart: string;
            page: string;
            timeFromStart: string;
        }> = []
        const sortedKeys = Array.from(this.memoryLogs.keys()).sort()

        for (let i = 1; i < sortedKeys.length; i++) {
            const prevKey = sortedKeys[i - 1]
            const currKey = sortedKeys[i]
            const prevMemory = this.memoryLogs.get(prevKey)!
            const currMemory = this.memoryLogs.get(currKey)!

            const change = Math.round((currMemory.usedJSHeapSize - prevMemory.usedJSHeapSize) / 1024 / 1024)

            // 只记录增加20MB以上的变化，不记录减少的变化
            if (change >= 20) {
                // 计算从应用启动到峰值变化的时间
                const runtimeFromStartMs = currKey - this.appStartTime
                const runtimeMinutes = Math.floor(runtimeFromStartMs / 1000 / 60)
                const runtimeSeconds = Math.floor((runtimeFromStartMs % (1000 * 60)) / 1000)
                const runtimeFromStart = `${runtimeMinutes}分${runtimeSeconds}秒`

                // 获取当时所在页面
                const page = this.getPageAtTime(currKey)

                // 格式化时间显示
                const timeFromStart = new Date(currKey).toLocaleTimeString()

                changes.push({
                    timestamp: currKey,
                    change,
                    memory: Math.round(currMemory.usedJSHeapSize / 1024 / 1024),
                    runtimeFromStart,
                    page,
                    timeFromStart
                })
            }
        }

        return changes
    }
}

// 导出单例实例
export const memoryMonitor = MemoryMonitor.getInstance()

// 在开发环境下自动启动监控
if (process.env.NODE_ENV === 'development') {
    setTimeout(() => {
        // 开发环境：3秒监控一次，适合快速发现问题，并显示DOM面板
        memoryMonitor.clearLogs()
        memoryMonitor.startMonitoring(3000, 300, 20, true) // 显示DOM面板
        
        // 显示使用提示
        console.log('🔍 内存监控已启动！')
        console.log('📱 DOM面板已创建（右上角浮动面板）')
        console.log('💾 手动保存: memoryMonitor.saveDataToFile()')
        console.log('📊 查看图表: 打开 memory-data/index.html')
        console.log('📋 生成报告: memoryMonitor.generateDetailedReport()')
        console.log('ℹ️ 自动保存条件: 内存使用率≥40% | 峰值变化 | 增长趋势 | 运行≥5分钟 | 内存≥150MB')
    }, 1000)

    // 页面刷新前自动保存数据（仅在检测到问题时）
    // if (typeof window !== 'undefined') {
    //     window.addEventListener('beforeunload', () => {
    //         // 检查是否有问题需要保存数据
    //         if (memoryMonitor.shouldSaveData()) {
    //             memoryMonitor.saveDataToFile()
    //         }
    //     })
    // }
}
(window as any).MemoryMonitor = MemoryMonitor;
export default memoryMonitor
