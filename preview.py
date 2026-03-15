import codecs
import csv

input_file = 'c:/Users/miyat/OneDrive/Desktop/Board/情ＳＹＳフォーラム.csv'
output_file = 'c:/Users/miyat/OneDrive/Desktop/Board/preview.txt'

with open(input_file, 'rb') as f:
    raw = f.read(5000)
    best_enc = None
    for enc in ['utf-8-sig', 'utf-8', 'cp932', 'euc-jp']:
        try:
            raw.decode(enc)
            best_enc = enc
            break
        except UnicodeDecodeError:
            continue

if best_enc:
    with open(output_file, 'w', encoding='utf-8') as out:
        with open(input_file, 'r', encoding=best_enc) as inf:
            reader = csv.reader(inf)
            for i in range(5):
                try:
                    row = next(reader)
                    out.write(','.join([f'"{r}"' for r in row]) + '\n')
                except StopIteration:
                    break
    print(f"Successfully decoded with {best_enc} and saved preview.")
else:
    print("Could not guess encoding.")
