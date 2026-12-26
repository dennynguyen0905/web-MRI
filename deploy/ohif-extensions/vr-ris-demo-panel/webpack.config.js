const path = require('path');

module.exports = {
  entry: './src/index.js',
  target: 'web',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'vr-ris-demo-panel.bundle.js',
    // Không dùng output.library: ảnh ohif/viewer này KHÔNG expose window.React/window.ReactDOM
    // (đã kiểm tra trực tiếp trong bundle, xem doc/07-pacs-dicom.md) nên extension phải đóng gói
    // theo kiểu "chạy và tự gắn biến global" (side-effect), không phải UMD module chuẩn.
  },
  module: {
    rules: [
      {
        test: /\.jsx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: ['@babel/preset-env', '@babel/preset-react'],
          },
        },
      },
    ],
  },
  resolve: {
    extensions: ['.js', '.jsx'],
  },
};
