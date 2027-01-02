// Картограф → Unity: a small JSON reader for the description inside a GLB file. JsonUtility does not tell a missing number
// from 0, and in glTF 0 is the first mesh or accessor.
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;

namespace Kartograf.UnityImport
{
    /// <summary>Objects become Dictionary&lt;string, object&gt;, arrays List&lt;object&gt;, numbers double.</summary>
    public sealed class KJson
    {
        private const int MaxDepth = 32;
        private readonly string _text;
        private int _at;

        private KJson(string text) { _text = text; }

        public static Dictionary<string, object> ParseObject(string text)
        {
            var reader = new KJson(text);
            var value = reader.Value(0) as Dictionary<string, object>;
            reader.SkipSpace();
            if (value == null || reader._at != text.Length) throw reader.Damaged();
            return value;
        }

        private InvalidDataException Damaged()
        {
            return new InvalidDataException(KL.T("повреждено описание модели (JSON), знак ", "the description of the model (JSON) is damaged at character ") + _at);
        }

        private void SkipSpace()
        {
            while (_at < _text.Length && " \t\r\n".IndexOf(_text[_at]) >= 0) _at++;
        }

        private char Peek()
        {
            SkipSpace();
            if (_at >= _text.Length) throw Damaged();
            return _text[_at];
        }

        private bool Take(char wanted)
        {
            if (Peek() != wanted) return false;
            _at++;
            return true;
        }

        private object Value(int depth)
        {
            if (depth > MaxDepth) throw Damaged();
            switch (Peek())
            {
                case '{': return Object(depth);
                case '[': return Array(depth);
                case '"': return String();
                case 't': return Word("true", true);
                case 'f': return Word("false", false);
                case 'n': return Word("null", null);
                default: return Number();
            }
        }

        private object Word(string word, object value)
        {
            if (string.CompareOrdinal(_text, _at, word, 0, word.Length) != 0) throw Damaged();
            _at += word.Length;
            return value;
        }

        private object Number()
        {
            int from = _at;
            while (_at < _text.Length && "+-.eE0123456789".IndexOf(_text[_at]) >= 0) _at++;
            double number;
            if (!double.TryParse(_text.Substring(from, _at - from), NumberStyles.Float, CultureInfo.InvariantCulture, out number)) throw Damaged();
            return number;
        }

        private object Object(int depth)
        {
            var fields = new Dictionary<string, object>();
            _at++;
            if (Take('}')) return fields;
            do
            {
                if (Peek() != '"') throw Damaged();
                string key = String();
                if (!Take(':')) throw Damaged();
                fields[key] = Value(depth + 1);
            } while (Take(','));
            if (!Take('}')) throw Damaged();
            return fields;
        }

        private object Array(int depth)
        {
            var items = new List<object>();
            _at++;
            if (Take(']')) return items;
            do items.Add(Value(depth + 1)); while (Take(','));
            if (!Take(']')) throw Damaged();
            return items;
        }

        private string String()
        {
            var text = new StringBuilder();
            _at++;
            while (true)
            {
                if (_at >= _text.Length) throw Damaged();
                char ch = _text[_at++];
                if (ch == '"') return text.ToString();
                text.Append(ch == '\\' ? Escaped() : ch);
            }
        }

        private char Escaped()
        {
            if (_at >= _text.Length) throw Damaged();
            char ch = _text[_at++];
            switch (ch)
            {
                case 'n': return '\n';
                case 't': return '\t';
                case 'r': return '\r';
                case 'b': return '\b';
                case 'f': return '\f';
                case '"': case '\\': case '/': return ch;
                case 'u': break;
                default: throw Damaged();
            }
            ushort code;
            if (_at + 4 > _text.Length || !ushort.TryParse(_text.Substring(_at, 4), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out code)) throw Damaged();
            _at += 4;
            return (char)code;
        }
    }
}
