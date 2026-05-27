require('@babel/register')({ presets: ['@babel/preset-react'] });
const React = require('react');
const ReactDOMServer = require('react-dom/server');
const { useChat } = require('@ai-sdk/react');
function Test() {
  const chat = useChat();
  console.log("KEYS:", Object.keys(chat));
  return React.createElement('div', null, 'test');
}
ReactDOMServer.renderToStaticMarkup(React.createElement(Test));
