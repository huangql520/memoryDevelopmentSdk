// 测试文件 - 验证类型声明是否正确工作
import { memoryMonitor } from 'memory-monitor-sdk';

// 测试类型声明
const monitor = memoryMonitor;

// 测试方法调用（这些应该都有类型提示）
monitor.startMonitoring();
monitor.setCurrentPage('test-page');
monitor.stopMonitoring();

// 测试返回值类型
const trend = monitor.getMemoryTrend();
const report = monitor.generateReport();
const detailedReport = monitor.generateDetailedReport('warning');

console.log('TypeScript 类型声明测试通过！');
