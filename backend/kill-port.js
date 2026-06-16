const { exec } = require('child_process');
const platform = require('os').platform();

console.log('正在查找占用3001端口的进程...');

if (platform === 'win32') {
    exec('netstat -ano | findstr :3001', (error, stdout, stderr) => {
        if (error) {
            console.log('没有找到占用3001端口的进程');
            return;
        }
        console.log('找到占用端口的进程：');
        console.log(stdout);
        
        const lines = stdout.split('\n');
        lines.forEach(line => {
            const match = line.match(/(\d+)\s*$/);
            if (match) {
                const pid = match[1];
                console.log(`正在杀死进程 ${pid}...`);
                exec(`taskkill /F /PID ${pid}`, (err, stdout, stderr) => {
                    if (err) {
                        console.log(`杀死进程 ${pid} 失败:`, err.message);
                    } else {
                        console.log(`进程 ${pid} 已被杀死`);
                    }
                });
            }
        });
    });
} else {
    exec('lsof -ti:3001', (error, stdout, stderr) => {
        if (error) {
            console.log('没有找到占用3001端口的进程');
            return;
        }
        
        const pids = stdout.trim().split('\n');
        pids.forEach(pid => {
            if (pid) {
                console.log(`正在杀死进程 ${pid}...`);
                exec(`kill -9 ${pid}`, (err, stdout, stderr) => {
                    if (err) {
                        console.log(`杀死进程 ${pid} 失败:`, err.message);
                    } else {
                        console.log(`进程 ${pid} 已被杀死`);
                    }
                });
            }
        });
    });
}

setTimeout(() => {
    console.log('端口清理完成，可以重新启动服务器了');
    console.log('运行: node app.js');
}, 2000);
