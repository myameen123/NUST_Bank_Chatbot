// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';
import { TextEncoder, TextDecoder } from 'util';

// The jsdom version Create React App's Jest uses lacks these, and React Router 7 needs them
Object.assign(global, { TextEncoder, TextDecoder });

// jsdom doesn't implement scrolling; the chat scrolls to its newest message
window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {};
