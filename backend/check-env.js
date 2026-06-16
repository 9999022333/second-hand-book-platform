console.log('=== 环境变量诊断 ===');
console.log('CORS_ORIGIN:', process.env.CORS_ORIGIN);
console.log('MONGO_URI:', process.env.MONGO_URI ? '已设置' : '未设置');
console.log('JWT_SECRET:', process.env.JWT_SECRET ? '已设置' : '未设置');
console.log('PORT:', process.env.PORT);
console.log('NODE_ENV:', process.env.NODE_ENV);
console.log('==================');
